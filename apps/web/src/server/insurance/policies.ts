import "server-only";
import { type Db, Prisma, type Tx, nextSequenceValue, prisma } from "@agrilink/db";
import { type TriggerSpec, coverDisclosure, premiumFor, sumInsured } from "@agrilink/finance";
import { cancelPolicySchema, enrolPolicySchema, formatLe } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import type { z } from "zod";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { confirmFarmerPin } from "../finance/common";
import { notify } from "../notify/service";
import { licensed } from "../partners/service";
import { createDirectPayment, dispatchPayments } from "../payments/service";
import { PREMIUM_PRIORITY, premiumInFlight } from "./premium";

/**
 * Index insurance for farmers (module 12). The insurer carries the risk and holds the premiums;
 * SaloneFarm only shows the terms, takes the farmer's PIN and sends payment instructions.
 */
const LIVE = ["QUOTED", "ACTIVE", "CLAIMED"] as const;
const dmy = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: "UTC" });

const withInsurer = { insurerOrg: { select: { id: true, name: true } } } as const;
type Product = Prisma.InsuranceProductGetPayload<{ include: typeof withInsurer }>;

const onSale = (now: Date): Prisma.InsuranceProductWhereInput => ({
  active: true,
  enrolBy: { gt: now },
  insurerOrg: { is: licensed },
});

async function farmerFacts(db: Db, farmerId: string) {
  const f = await db.farmer.findUnique({
    where: { id: farmerId },
    include: {
      district: { select: { id: true, name: true } },
      plots: { select: { cropCycles: { select: { cropId: true } } } },
      policies: { where: { status: { in: [...LIVE] } }, select: { productId: true } },
    },
  });
  if (!f) throw notFound("Farmer");
  return {
    ...f,
    cropIds: new Set(f.plots.flatMap((p) => p.cropCycles.map((c) => c.cropId))),
    covered: new Set(f.policies.map((p) => p.productId)),
  };
}
type Facts = Awaited<ReturnType<typeof farmerFacts>>;

const suits = (p: Product, f: Facts) =>
  !f.covered.has(p.id) &&
  (!p.districtIds.length || p.districtIds.includes(f.districtId)) &&
  (!p.cropIds.length || p.cropIds.some((c) => f.cropIds.has(c)));

function quote(p: Product, f: Facts, mode: "SALES" | "LOAN", loanLe?: string) {
  const sumLe = sumInsured(p.sumInsuredRule, p.fixedSumLe?.toFixed(2), loanLe);
  const premiumLe = premiumFor(sumLe, p.premiumPct.toString());
  const terms = {
    insurerName: p.insurerOrg.name,
    productName: p.name,
    premiumLe,
    sumInsuredLe: sumLe,
    enrolBy: p.enrolBy,
    coverFrom: p.coverFrom,
    coverTo: p.coverTo,
    spec: p.triggerSpec as unknown as TriggerSpec,
    districtId: f.district.id,
    districtName: f.district.name,
    mode,
  };
  return {
    productId: p.id,
    name: p.name,
    insurer: p.insurerOrg.name,
    premiumLe,
    sumInsuredLe: sumLe,
    enrolBy: p.enrolBy,
    en: coverDisclosure(terms, "en").lines,
    kri: coverDisclosure(terms, "kri").lines,
  };
}
export type CoverQuote = ReturnType<typeof quote>;

const own = (actor: Actor) => {
  if (!can(actor, "insurance.buy") || !actor.farmerId) throw forbidden();
  return actor.farmerId;
};

/** The farmer's cover and what they can buy today. */
export async function myInsurance(actor: Actor, now = new Date()) {
  const farmerId = own(actor);
  const [policies, facts, products] = await Promise.all([
    prisma.policy.findMany({
      where: { farmerId },
      orderBy: { createdAt: "desc" },
      include: {
        product: { include: withInsurer },
        claims: { orderBy: { createdAt: "desc" }, include: { triggerEvent: true } },
        loan: { select: { ref: true, premiumLe: true } },
      },
    }),
    farmerFacts(prisma, farmerId),
    prisma.insuranceProduct.findMany({
      where: { ...onSale(now), sumInsuredRule: "FIXED" },
      include: withInsurer,
      orderBy: { enrolBy: "asc" },
    }),
  ]);
  return {
    policies,
    offers: products.filter((p) => suits(p, facts)).map((p) => quote(p, facts, "SALES")),
  };
}

/** Cover the farmer may add to this loan. Always a separate choice — never part of the loan. */
export async function loanCoverOffers(
  farmerId: string,
  loanProductId: string,
  amountLe: string,
  now = new Date(),
) {
  const [facts, products] = await Promise.all([
    farmerFacts(prisma, farmerId),
    prisma.insuranceProduct.findMany({
      where: { ...onSale(now), bundleWithLoanProductIds: { has: loanProductId } },
      include: withInsurer,
    }),
  ]);
  return products.filter((p) => suits(p, facts)).map((p) => quote(p, facts, "LOAN", amountLe));
}

async function policyRef(tx: Tx) {
  return `POL-${String(await nextSequenceValue(tx, "policy")).padStart(6, "0")}`;
}

const alreadyCovered = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
    ? new AppError("CONFLICT", "You already have this cover.")
    : e;

/** Buy cover on its own. It starts only once the premium is fully paid. */
export async function enrolPolicy(
  actor: Actor,
  input: z.input<typeof enrolPolicySchema>,
  via: "APP" | "USSD" = "APP",
) {
  const farmerId = own(actor);
  const data = enrolPolicySchema.parse(input);
  const product = await prisma.insuranceProduct.findFirst({
    where: { id: data.productId, sumInsuredRule: "FIXED", ...onSale(new Date()) },
    include: withInsurer,
  });
  const facts = await farmerFacts(prisma, farmerId);
  if (product && facts.covered.has(product.id))
    throw new AppError("CONFLICT", "You already have this cover.");
  if (!product || !suits(product, facts)) throw notFound("Insurance");
  await confirmFarmerPin(farmerId, data.pin);
  const q = quote(product, facts, "SALES");
  const policy = await prisma
    .$transaction(async (tx) => {
      const p = await tx.policy.create({
        data: {
          ref: await policyRef(tx),
          productId: product.id,
          farmerId,
          districtId: facts.districtId,
          sumInsuredLe: q.sumInsuredLe,
          premiumLe: q.premiumLe,
          premiumMode: "SALES",
          coverFrom: product.coverFrom,
          coverTo: product.coverTo,
          disclosure: { en: q.en, kri: q.kri },
          disclosureAcceptedAt: new Date(),
          acceptedVia: via,
        },
      });
      const rule = await tx.splitRule.create({
        data: {
          farmerId,
          type: "INSURANCE_PREMIUM",
          priority: PREMIUM_PRIORITY,
          mode: "OUTSTANDING_BALANCE",
          targetType: "POLICY",
          targetId: p.id,
          consentRef: `POLICY:${p.ref}`,
          validTo: product.enrolBy,
        },
      });
      await audit(tx, {
        actor,
        action: "policy.agreed",
        entity: "Policy",
        entityId: p.id,
        after: { ref: p.ref, product: product.name, premiumLe: q.premiumLe, pinConfirmed: true },
      });
      return tx.policy.update({ where: { id: p.id }, data: { splitRuleId: rule.id } });
    })
    .catch((e) => {
      throw alreadyCovered(e);
    });
  await notify({
    phone: facts.phone,
    template: "insurance.agreed",
    vars: {
      product: product.name,
      premium: formatLe(q.premiumLe),
      date: dmy(product.enrolBy),
      ref: policy.ref,
    },
  });
  return policy;
}

/** Check the cover a farmer ticked with a loan. Call before asking for the PIN. */
export async function loanCoverQuote(
  farmerId: string,
  loanProductId: string,
  amountLe: string,
  insuranceProductId: string,
) {
  const offers = await loanCoverOffers(farmerId, loanProductId, amountLe);
  const q = offers.find((o) => o.productId === insuranceProductId);
  if (!q) throw new AppError("CONFLICT", "This cover is no longer available. Untick it.");
  return q;
}

/** Create the cover together with the loan. The PIN was checked for both sets of terms. */
export async function addLoanCover(
  tx: Tx,
  actor: Actor,
  loan: { id: string; ref: string; farmerId: string },
  q: CoverQuote,
) {
  const [product, farmer] = [
    await tx.insuranceProduct.findUniqueOrThrow({ where: { id: q.productId } }),
    await tx.farmer.findUniqueOrThrow({ where: { id: loan.farmerId } }),
  ];
  try {
    const p = await tx.policy.create({
      data: {
        ref: await policyRef(tx),
        productId: product.id,
        farmerId: loan.farmerId,
        districtId: farmer.districtId,
        loanId: loan.id,
        sumInsuredLe: q.sumInsuredLe,
        premiumLe: q.premiumLe,
        premiumMode: "LOAN",
        coverFrom: product.coverFrom,
        coverTo: product.coverTo,
        disclosure: { en: q.en, kri: q.kri },
        disclosureAcceptedAt: new Date(),
        acceptedVia: "APP",
      },
    });
    await audit(tx, {
      actor,
      action: "policy.agreed",
      entity: "Policy",
      entityId: p.id,
      after: { ref: p.ref, loan: loan.ref, premiumLe: q.premiumLe, pinConfirmed: true },
    });
    return p;
  } catch (e) {
    throw alreadyCovered(e);
  }
}

/**
 * First use of the voucher: the lender pays the premium to the insurer and it becomes part of the
 * loan. Nothing is owed for cover that can no longer start.
 */
export async function financePremium(
  tx: Tx,
  loan: {
    id: string;
    ref: string;
    lenderOrgId: string;
    farmerId: string;
    premiumLe: Prisma.Decimal;
  },
  now = new Date(),
): Promise<{ premiumLe: Prisma.Decimal; paymentId: string | null; lapsedId: string | null }> {
  const same = { premiumLe: loan.premiumLe, paymentId: null, lapsedId: null };
  if (loan.premiumLe.gt(0)) return same;
  const p = await tx.policy.findUnique({
    where: { loanId: loan.id },
    include: { product: { select: { enrolBy: true } } },
  });
  if (!p || p.status !== "QUOTED") return same;
  if (p.product.enrolBy <= now) {
    await tx.policy.update({ where: { id: p.id }, data: { status: "LAPSED", closedAt: now } });
    return { ...same, lapsedId: p.id };
  }
  const pay = await createDirectPayment(tx, {
    type: "INSURANCE_PREMIUM",
    payerOrgId: loan.lenderOrgId,
    farmerId: loan.farmerId,
    amountLe: p.premiumLe.toFixed(2),
    idempotencyKey: `premium:${p.id}`,
    split: { type: "INSURANCE_PREMIUM", targetType: "POLICY", targetId: p.id },
    narration: `SaloneFarm premium ${p.ref}`,
    context: { policyId: p.id, loanId: loan.id },
  });
  return { premiumLe: p.premiumLe, paymentId: pay.id, lapsedId: null };
}

/** The loan ended before the voucher was used: the cover ends too and nothing is owed. */
export async function cancelLoanCover(tx: Tx, loanId: string) {
  await tx.policy.updateMany({
    where: { loanId, status: "QUOTED" },
    data: { status: "CANCELLED", closedAt: new Date() },
  });
}

/** The farmer changes their mind before cover starts. What was paid goes back. */
export async function cancelPolicy(
  actor: Actor,
  policyId: string,
  input: z.input<typeof cancelPolicySchema>,
) {
  const farmerId = own(actor);
  const { pin } = cancelPolicySchema.parse(input);
  const p = await prisma.policy.findFirst({ where: { id: policyId, farmerId } });
  if (!p) throw notFound("Policy");
  if (p.status !== "QUOTED")
    throw new AppError("CONFLICT", "Cover that has started can't be cancelled.");
  await confirmFarmerPin(farmerId, pin);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Policy" WHERE id = ${p.id} FOR UPDATE`;
    const [fresh, financed] = [
      await tx.policy.findUniqueOrThrow({ where: { id: p.id } }),
      p.loanId ? await tx.loan.count({ where: { id: p.loanId, premiumLe: { gt: 0 } } }) : 0,
    ];
    if (fresh.status !== "QUOTED" || financed)
      throw new AppError("CONFLICT", "Cover that has started can't be cancelled.");
    await tx.policy.update({
      where: { id: p.id },
      data: { status: "CANCELLED", closedAt: new Date() },
    });
    if (p.splitRuleId)
      await tx.splitRule.update({ where: { id: p.splitRuleId }, data: { active: false } });
    await audit(tx, {
      actor,
      action: "policy.cancelled",
      entity: "Policy",
      entityId: p.id,
      after: { ref: p.ref, pinConfirmed: true },
    });
  });
  await refundPremium(p.id);
}

/**
 * Send back premium that bought no cover (late, cancelled, paid twice): insurer → farmer.
 * Without a wallet it waits for the daily job.
 */
export async function refundPremium(policyId: string): Promise<string | null> {
  const paymentId = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Policy" WHERE id = ${policyId} FOR UPDATE`;
    const p = await tx.policy.findUniqueOrThrow({
      where: { id: policyId },
      include: {
        product: { select: { insurerOrgId: true } },
        farmer: { include: { wallets: { where: { isPrimary: true }, take: 1 } } },
      },
    });
    if (p.premiumMode === "LOAN") return null; // the lender's money: it only leaves for cover that starts
    const kept =
      p.status === "LAPSED" || p.status === "CANCELLED" ? new Prisma.Decimal(0) : p.premiumLe;
    const due = p.premiumPaidLe.minus(p.refundedLe).minus(kept);
    const wallet = p.farmer.wallets[0];
    if (due.lte(0) || !wallet) return null;
    const pay = await createDirectPayment(tx, {
      type: "PREMIUM_REFUND",
      payerOrgId: p.product.insurerOrgId,
      farmerId: p.farmerId,
      amountLe: due.toFixed(2),
      idempotencyKey: `premium-refund:${p.id}:${p.refundedLe.toFixed(2)}`,
      split: { type: "FARMER_WALLET", targetType: "WALLET", targetId: wallet.id },
      narration: `SaloneFarm premium refund ${p.ref}`,
      sourceAccountCode: `POLICY:${p.id}`,
      context: { policyId: p.id },
    });
    await tx.policy.update({
      where: { id: p.id },
      data: { refundedLe: p.refundedLe.plus(due) },
    });
    return pay.id;
  });
  if (paymentId) await dispatchPayments([paymentId]);
  return paymentId;
}

export async function notifyLapsed(policyId: string) {
  const p = await prisma.policy.findUniqueOrThrow({
    where: { id: policyId },
    include: { farmer: { select: { phone: true } }, product: { select: { name: true } } },
  });
  const back = p.premiumMode === "SALES" ? p.premiumPaidLe : new Prisma.Decimal(0);
  await notify({
    phone: p.farmer.phone,
    template: "insurance.lapsed",
    vars: {
      product: p.product.name,
      ref: p.ref,
      refund: back.gt(0) ? formatLe(back.toFixed(2)) : "none",
    },
    dedupeKey: `insurance.lapsed:${p.id}`,
  });
}

/** After a confirmed premium (split.succeeded, or a pay link). */
export async function afterPremium(e: {
  policyId: string;
  activated: boolean;
  refundDue: boolean;
}) {
  if (e.activated) {
    const p = await prisma.policy.findUniqueOrThrow({
      where: { id: e.policyId },
      include: { farmer: { select: { phone: true } }, product: { include: withInsurer } },
    });
    await notify({
      phone: p.farmer.phone,
      template: "insurance.active",
      vars: {
        insurer: p.product.insurerOrg.name,
        product: p.product.name,
        sum: formatLe(p.sumInsuredLe.toFixed(2)),
        from: dmy(p.coverFrom),
        to: dmy(p.coverTo),
        ref: p.ref,
      },
      dedupeKey: `insurance.active:${p.id}`,
    });
  }
  if (e.refundDue) await refundPremium(e.policyId);
}

export async function notifyRefund(policyId: string, amountLe: string) {
  const p = await prisma.policy.findUniqueOrThrow({
    where: { id: policyId },
    include: { farmer: { select: { phone: true } } },
  });
  await notify({
    phone: p.farmer.phone,
    template: "insurance.refunded",
    vars: { amount: formatLe(amountLe), ref: p.ref },
  });
}

/** Daily: cover that was not paid in time lapses, finished cover expires, waiting refunds go out. */
export async function runPolicyJob(now = new Date()) {
  const late = await prisma.policy.findMany({
    where: { status: "QUOTED", product: { enrolBy: { lte: now } } },
    select: { id: true },
  });
  let lapsed = 0;
  for (const { id } of late) {
    const done = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Policy" WHERE id = ${id} FOR UPDATE`;
      const p = await tx.policy.findUniqueOrThrow({ where: { id }, include: { loan: true } });
      // Sent in time but not confirmed yet: wait for the answer.
      if (p.status !== "QUOTED" || (await premiumInFlight(tx, id)).gt(0)) return false;
      await tx.policy.update({ where: { id }, data: { status: "LAPSED", closedAt: now } });
      if (p.splitRuleId)
        await tx.splitRule.update({ where: { id: p.splitRuleId }, data: { active: false } });
      if (p.loan?.premiumLe.gt(0)) {
        // The lender's payment never went through: take the premium off the loan again.
        const total = Prisma.Decimal.max((p.loan.totalDueLe ?? p.premiumLe).minus(p.premiumLe), 0);
        await tx.loan.update({
          where: { id: p.loan.id },
          data: { premiumLe: 0, totalDueLe: total },
        });
      }
      await audit(tx, {
        actor: null,
        action: "policy.lapsed",
        entity: "Policy",
        entityId: id,
        after: {
          ref: p.ref,
          paidLe: p.premiumPaidLe.toFixed(2),
          ...(p.loan?.premiumLe.gt(0) ? { removedFromLoan: p.loan.ref } : {}),
        },
      });
      return true;
    });
    if (!done) continue;
    lapsed++;
    await notifyLapsed(id);
  }
  const expired = await prisma.policy.updateMany({
    where: { status: "ACTIVE", coverTo: { lt: now } },
    data: { status: "EXPIRED", closedAt: now },
  });
  const owed = await prisma.policy.findMany({
    where: {
      premiumMode: "SALES",
      status: { in: ["LAPSED", "CANCELLED"] },
      premiumPaidLe: { gt: prisma.policy.fields.refundedLe },
    },
    select: { id: true },
  });
  let refunds = 0;
  for (const { id } of owed) if (await refundPremium(id)) refunds++;
  return { lapsed, expired: expired.count, refunds };
}
