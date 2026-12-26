import "server-only";
import { Prisma, nextSequenceValue, prisma } from "@agrilink/db";
import {
  type TriggerSpec,
  claimAmount,
  evaluateTrigger,
  periodInCover,
  periodRange,
} from "@agrilink/finance";
import { formatLe, readingSchema, type ReadingInput } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { notify } from "../notify/service";
import { createDirectPayment, dispatchPayments } from "../payments/service";

/**
 * Index triggers (module 12). The insurer sends one number per district and month; when it passes
 * the product's threshold every covered farmer there is paid, without a claim form. The money goes
 * from the insurer straight to the farmer's wallet.
 */
const COVERED = ["ACTIVE", "EXPIRED", "CLAIMED"] as const;

export function insurerOrgId(actor: Actor): string {
  if (actor.role !== "INSURER" || !actor.orgId || !can(actor, "insurance.trigger"))
    throw forbidden();
  return actor.orgId;
}

async function resolve(insurerOrgId: string, input: ReadingInput, now: Date) {
  const r = readingSchema.parse(input);
  const product = await prisma.insuranceProduct.findFirst({
    where: { id: r.productId, insurerOrgId },
  });
  if (!product) throw notFound("Insurance product");
  const district = await prisma.district.findFirst({
    where: {
      OR: [
        { id: r.district },
        { code: r.district.toUpperCase() },
        { name: { equals: r.district, mode: "insensitive" } },
      ],
    },
  });
  if (!district) throw new AppError("VALIDATION", `Unknown district: ${r.district}`);
  if (product.districtIds.length && !product.districtIds.includes(district.id))
    throw new AppError("VALIDATION", `${product.name} is not sold in ${district.name}.`);
  if (!periodInCover(r.period, product.coverFrom, product.coverTo))
    throw new AppError("VALIDATION", `${r.period} is outside the cover of ${product.name}.`);
  // Half a month of rain is always "too little": wait until the month is over.
  if (periodRange(r.period).end > now)
    throw new AppError("VALIDATION", `${r.period} is not over yet.`);
  const spec = product.triggerSpec as unknown as TriggerSpec;
  return { ...r, product, district, ...evaluateTrigger(spec, district.id, r.value) };
}
type Resolved = Awaited<ReturnType<typeof resolve>>;

function coveredPolicies(r: Resolved): Prisma.PolicyWhereInput {
  return {
    productId: r.product.id,
    districtId: r.district.id,
    activatedAt: { not: null },
    status: { in: [...COVERED] },
  };
}

/** What a reading would do, before anything is saved or paid. */
export async function previewReadings(actor: Actor, inputs: ReadingInput[], now = new Date()) {
  const orgId = insurerOrgId(actor);
  if (!inputs.length || inputs.length > 200)
    throw new AppError("VALIDATION", "Send between 1 and 200 readings.");
  const rows = [];
  for (const input of inputs) {
    const base = {
      productId: input.productId,
      district: input.district,
      period: input.period,
      value: Number(input.value),
    };
    try {
      const r = await resolve(orgId, input, now);
      const [seen, policies] = await Promise.all([
        prisma.triggerEvent.findUnique({
          where: {
            productId_districtId_period: {
              productId: r.product.id,
              districtId: r.district.id,
              period: r.period,
            },
          },
        }),
        prisma.policy.findMany({
          where: coveredPolicies(r),
          select: { sumInsuredLe: true, claims: { select: { amountLe: true } } },
        }),
      ]);
      const total = r.triggered
        ? policies.reduce(
            (s, p) => s.plus(claimAmount(p.sumInsuredLe.toFixed(2), r.payoutPct!, claimed(p))),
            new Prisma.Decimal(0),
          )
        : new Prisma.Decimal(0);
      rows.push({
        ...base,
        product: r.product.name,
        district: r.district.name,
        triggered: r.triggered,
        payoutPct: r.payoutPct,
        policies: policies.length,
        totalLe: total.toFixed(2),
        error: seen ? "Already recorded" : null,
      });
    } catch (e) {
      const message = e instanceof AppError ? e.message : "Check this row.";
      rows.push({
        ...base,
        product: "",
        triggered: false,
        payoutPct: null,
        policies: 0,
        totalLe: "0.00",
        error: message,
      });
    }
  }
  return rows;
}

const claimed = (p: { claims: { amountLe: Prisma.Decimal }[] }) =>
  p.claims.reduce((s, c) => s.plus(c.amountLe), new Prisma.Decimal(0)).toFixed(2);

/**
 * Save readings and pay. All readings are checked first, so a mistake in one saves none. A reading
 * that is already there is skipped: it can never pay twice.
 */
export async function recordReadings(
  by: { orgId: string; actor: Actor | null; source: "INSURER_UPLOAD" | "INSURER_FEED" },
  inputs: ReadingInput[],
  now = new Date(),
) {
  const resolved: Resolved[] = [];
  for (const i of inputs) resolved.push(await resolve(by.orgId, i, now));
  const claimIds: string[] = [];
  let recorded = 0;
  for (const r of resolved) {
    const ids = await prisma.$transaction(
      async (tx) => {
        const created = await tx.triggerEvent.createManyAndReturn({
          data: [
            {
              productId: r.product.id,
              districtId: r.district.id,
              period: r.period,
              source: by.source,
              value: r.value,
              data: { spec: r.product.triggerSpec } as Prisma.InputJsonValue,
              triggered: r.triggered,
              payoutPct: r.payoutPct,
              createdById: by.actor?.userId ?? null,
            },
          ],
          skipDuplicates: true,
        });
        const event = created[0];
        if (!event) return null;
        await audit(tx, {
          actor: by.actor,
          action: "insurance.reading_recorded",
          entity: "TriggerEvent",
          entityId: event.id,
          after: {
            product: r.product.name,
            district: r.district.name,
            period: r.period,
            value: r.value,
            payoutPct: r.payoutPct,
            source: by.source,
          },
        });
        if (!r.triggered) return [];
        // Lock the policies: two readings at the same time must not pass the sum insured together.
        await tx.$queryRaw`SELECT id FROM "Policy" WHERE "productId" = ${r.product.id} AND "districtId" = ${r.district.id} ORDER BY id FOR UPDATE`;
        const policies = await tx.policy.findMany({
          where: coveredPolicies(r),
          select: { id: true, sumInsuredLe: true, claims: { select: { amountLe: true } } },
        });
        const due = policies
          .map((p) => {
            const amountLe = claimAmount(p.sumInsuredLe.toFixed(2), r.payoutPct!, claimed(p));
            const usedUp = p.sumInsuredLe.lte(new Prisma.Decimal(claimed(p)).plus(amountLe));
            return { policyId: p.id, amountLe, usedUp };
          })
          .filter((c) => Number(c.amountLe) > 0);
        if (!due.length) return [];
        const last = await nextSequenceValue(tx, "claim", due.length);
        const claims = await tx.claim.createManyAndReturn({
          data: due.map((c, i) => ({
            ref: `CLM-${String(last - due.length + 1 + i).padStart(6, "0")}`,
            policyId: c.policyId,
            triggerEventId: event.id,
            amountLe: c.amountLe,
          })),
          select: { id: true },
        });
        await tx.policy.updateMany({
          where: { id: { in: due.filter((c) => c.usedUp).map((c) => c.policyId) } },
          data: { status: "CLAIMED" },
        });
        return claims.map((c) => c.id);
      },
      { timeout: 60_000 },
    );
    if (ids === null) continue;
    recorded++;
    claimIds.push(...ids);
  }
  const paid = await payClaims(claimIds);
  return { recorded, skipped: resolved.length - recorded, claims: claimIds.length, ...paid };
}

/** Start the payment of waiting claims. Idempotent per claim. */
export async function payClaims(ids?: string[]) {
  const claims = await prisma.claim.findMany({
    where: { status: "PENDING", ...(ids ? { id: { in: ids } } : {}) },
    orderBy: { createdAt: "asc" },
    include: {
      policy: {
        include: {
          product: { select: { insurerOrgId: true } },
          farmer: { include: { wallets: { where: { isPrimary: true }, take: 1 } } },
        },
      },
    },
  });
  let started = 0;
  let waiting = 0;
  for (const c of claims) {
    const { farmer, product } = c.policy;
    const wallet = farmer.wallets[0];
    if (!wallet) {
      waiting++;
      await notify({
        phone: farmer.phone,
        template: "insurance.claimWaiting",
        vars: { amount: formatLe(c.amountLe.toFixed(2)), ref: c.ref },
        dedupeKey: `insurance.claimWaiting:${c.id}`,
      });
      continue;
    }
    try {
      const paymentId = await prisma.$transaction(async (tx) => {
        const pay = await createDirectPayment(tx, {
          type: "CLAIM_PAYOUT",
          payerOrgId: product.insurerOrgId,
          farmerId: farmer.id,
          amountLe: c.amountLe.toFixed(2),
          idempotencyKey: `claim:${c.id}`,
          split: { type: "FARMER_WALLET", targetType: "WALLET", targetId: wallet.id },
          narration: `SaloneFarm insurance ${c.ref}`,
          context: { claimId: c.id },
        });
        await tx.claim.update({
          where: { id: c.id },
          data: { status: "APPROVED", paymentId: pay.id },
        });
        return pay.id;
      });
      await dispatchPayments([paymentId]);
      started++;
    } catch (e) {
      waiting++;
      await prisma.claim.update({
        where: { id: c.id },
        data: { note: (e as Error).message.slice(0, 300) },
      });
    }
  }
  return { started, waiting };
}

export async function notifyClaimPaid(claimId: string) {
  const c = await prisma.claim.findUniqueOrThrow({
    where: { id: claimId },
    include: {
      triggerEvent: { include: { district: true } },
      policy: {
        include: {
          farmer: { select: { phone: true } },
          product: { include: { insurerOrg: { select: { name: true } } } },
        },
      },
    },
  });
  const spec = c.policy.product.triggerSpec as unknown as TriggerSpec;
  const month = periodRange(c.triggerEvent.period).start.toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const value = Number(c.triggerEvent.value);
  const rain = spec.metric === "RAINFALL_MM";
  const at = `(${value} ${rain ? "mm" : "kg/acre"}, ${month})`;
  const few = spec.direction === "BELOW";
  await notify({
    phone: c.policy.farmer.phone,
    template: "insurance.claimPaid",
    vars: {
      insurer: c.policy.product.insurerOrg.name,
      amount: formatLe(c.amountLe.toFixed(2)),
      cause: rain
        ? {
            en: `${few ? "too little" : "too much"} rain ${at}`,
            kri: `${few ? "smɔl" : "tu mɔs"} ren ${at}`,
          }
        : { en: `a poor harvest ${at}`, kri: `smɔl avɛst ${at}` },
      district: c.triggerEvent.district.name,
      ref: c.ref,
    },
    dedupeKey: `insurance.claimPaid:${c.id}`,
  });
}
