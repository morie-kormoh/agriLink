import "server-only";
import { Prisma, type Tx, prisma } from "@agrilink/db";
import {
  campaignPaybackSchema,
  formatLe,
  pledgePaybackSchema,
  type CampaignPaybackInput,
  type PledgePaybackInput,
} from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { sha256 } from "../crypto";
import { AppError, forbidden, notFound } from "../errors";
import { splitByWeight } from "./split";

/**
 * Paybacks typed in by the partner's staff, for partners whose system does not report them. The
 * money was already paid by the partner: this only writes it down.
 */
const PAYING_BACK = ["DEPLOYED", "REPAYING"];
const cents = (d: Prisma.Decimal) => BigInt(d.mul(100).toFixed(0));
const le = (c: bigint) => new Prisma.Decimal(c.toString()).div(100).toFixed(2);

/** Lock the campaign, so two paybacks (or a payback and closing) can't pass each other. */
async function lockCampaign(tx: Tx, actor: Actor, id: string) {
  if (!can(actor, "campaign.service") || !actor.orgId) throw forbidden();
  await tx.$queryRaw`SELECT id FROM "Campaign" WHERE id = ${id} FOR UPDATE`;
  const c = await tx.campaign.findFirst({ where: { id, partnerOrgId: actor.orgId } });
  if (!c) throw notFound("Campaign");
  if (!PAYING_BACK.includes(c.status))
    throw new AppError("CONFLICT", "This campaign is not paying people back now.");
  return c;
}

/** Take the campaign when its status is checked elsewhere. */
export const holdCampaign = (tx: Tx, id: string) =>
  tx.$queryRaw`SELECT id FROM "Campaign" WHERE id = ${id} FOR UPDATE`;

/** What a backer can still get: their money and the return the campaign expects. */
export function leftFor(
  p: { amountLe: Prisma.Decimal; repaidLe: Prisma.Decimal },
  pct: Prisma.Decimal | null,
) {
  const most = p.amountLe.mul(new Prisma.Decimal(pct ?? 0).div(100).plus(1)).toDecimalPlaces(2);
  return Prisma.Decimal.max(most.minus(p.repaidLe), 0);
}

export const tooMuch = (left: string) =>
  new AppError("VALIDATION", `Only ${formatLe(left)} is left to pay back here.`);

/** Backers are paid from what farmers repay: what came in, what went to backers, what is left. */
export async function campaignMoney(campaignId: string, db: Pick<Tx, "pledge" | "loan"> = prisma) {
  const loans = await db.loan.aggregate({
    where: { campaignId, status: { notIn: ["CANCELLED", "DECLINED"] } },
    _sum: { repaidLe: true },
  });
  const pledges = await db.pledge.aggregate({ where: { campaignId }, _sum: { repaidLe: true } });
  const farmers = loans._sum.repaidLe ?? new Prisma.Decimal(0);
  const backers = pledges._sum.repaidLe ?? new Prisma.Decimal(0);
  return {
    farmersLe: farmers.toFixed(2),
    backersLe: backers.toFixed(2),
    leftLe: Prisma.Decimal.max(farmers.minus(backers), 0).toFixed(2),
  };
}

/** No payback without money from the farmers. Call it with the campaign locked. */
export async function farmersPaidFor(
  tx: Pick<Tx, "pledge" | "loan">,
  campaignId: string,
  amountLe: string,
) {
  const m = await campaignMoney(campaignId, tx);
  if (new Prisma.Decimal(amountLe).gt(m.leftLe))
    throw new AppError(
      "CONFLICT",
      `Farmers have repaid ${formatLe(m.farmersLe)} so far. Only ${formatLe(m.leftLe)} of it can be paid back now.`,
    );
}

/** The same payment must not be written down twice, by hand or after the partner's system did. */
async function rememberPayment(
  tx: Tx,
  partnerOrgId: string,
  campaignId: string,
  pledgeRef: string | null,
  body: { partnerRef: string; amountLe: string; lines?: { ref: string; amountLe: string }[] },
) {
  const pledges = pledgeRef
    ? [pledgeRef]
    : (await tx.pledge.findMany({ where: { campaignId }, select: { ref: true } })).map(
        (p) => p.ref,
      );
  const seen = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM "PartnerEvent" WHERE "partnerOrgId" = ${partnerOrgId} AND type = 'pledge.repaid'
      AND "processedAt" IS NOT NULL AND lower(body->>'partnerRef') = ${body.partnerRef.toLowerCase()}
      AND (body->>'campaignId' = ${campaignId} OR body->>'pledgeRef' = ANY(${pledges})) LIMIT 1`;
  if (seen.length)
    throw new AppError("CONFLICT", "A payback with this payment reference is already recorded.");
  await tx.partnerEvent.create({
    data: {
      partnerOrgId,
      eventId: `manual:${pledgeRef ?? campaignId}:${body.partnerRef.toLowerCase()}`,
      type: "pledge.repaid",
      body: { ...body, ...(pledgeRef ? { pledgeRef } : { campaignId }) },
      processedAt: new Date(),
    },
  });
}

/** One backer got money back. */
export async function recordPledgePayback(
  actor: Actor,
  pledgeId: string,
  input: PledgePaybackInput,
) {
  const data = pledgePaybackSchema.parse(input);
  const found = await prisma.pledge.findUnique({
    where: { id: pledgeId },
    select: { campaignId: true },
  });
  if (!found) throw notFound("Pledge");
  return prisma.$transaction(async (tx) => {
    const c = await lockCampaign(tx, actor, found.campaignId);
    const p = await tx.pledge.findUniqueOrThrow({ where: { id: pledgeId } });
    if (p.status !== "CONFIRMED" && p.status !== "REPAID")
      throw new AppError("CONFLICT", "This pledge was not paid, so there is nothing to pay back.");
    const left = leftFor(p, c.expectedReturnPct);
    if (left.lt(data.amountLe)) throw tooMuch(left.toFixed(2));
    await farmersPaidFor(tx, c.id, data.amountLe);
    await rememberPayment(tx, c.partnerOrgId, c.id, p.ref, {
      partnerRef: data.reference,
      amountLe: data.amountLe,
    });
    const repaidLe = p.repaidLe.plus(data.amountLe);
    await tx.pledge.update({
      where: { id: p.id },
      data: {
        repaidLe,
        ...(repaidLe.gte(p.amountLe) ? { status: "REPAID" } : {}),
        paybacks: {
          create: {
            amountLe: data.amountLe,
            reference: data.reference,
            source: "PARTNER_STAFF",
            createdById: actor.userId,
          },
        },
      },
    });
    await audit(tx, {
      actor,
      action: "pledge.repaid",
      entity: "Pledge",
      entityId: p.id,
      before: { repaidLe: p.repaidLe },
      after: { ref: p.ref, amountLe: data.amountLe, repaidLe, partnerRef: data.reference },
    });
  });
}

type Reader = Pick<Tx, "pledge">;
/** Who gets how much of a total: by what each one gave, up to what each one can still get. */
async function shares(
  db: Reader,
  c: { id: string; expectedReturnPct: Prisma.Decimal | null },
  totalLe: string,
) {
  const pledges = await db.pledge.findMany({
    where: { campaignId: c.id, status: { in: ["CONFIRMED", "REPAID"] } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, ref: true, backerName: true, amountLe: true, repaidLe: true },
  });
  const rows = pledges.map((p) => ({
    weight: cents(p.amountLe),
    left: cents(leftFor(p, c.expectedReturnPct)),
  }));
  const total = cents(new Prisma.Decimal(totalLe));
  const left = rows.reduce((s, r) => s + r.left, 0n);
  if (total > left) throw tooMuch(le(left));
  const split = splitByWeight(total, rows);
  const lines = pledges
    .map((p, i) => ({ id: p.id, ref: p.ref, name: p.backerName, amountLe: le(split[i]!) }))
    .filter((l) => l.amountLe !== "0.00");
  // Names the exact shares, so what is saved is what the person saw.
  return { lines, seen: sha256(JSON.stringify(lines.map((l) => [l.id, l.amountLe]))) };
}

/** Shows the shares. Nothing is saved. */
export async function previewCampaignPayback(actor: Actor, campaignId: string, amountLe: string) {
  const amount = campaignPaybackSchema.shape.amountLe.parse(amountLe);
  return prisma.$transaction(async (tx) => {
    const c = await lockCampaign(tx, actor, campaignId);
    const { lines, seen } = await shares(tx, c, amount);
    await farmersPaidFor(tx, c.id, amount);
    return {
      totalLe: amount,
      seen,
      lines: lines.map((l) => ({ ref: l.ref, name: l.name, amountLe: l.amountLe })),
    };
  });
}

/** The partner paid a total to all backers of a campaign. */
export async function recordCampaignPayback(
  actor: Actor,
  campaignId: string,
  input: CampaignPaybackInput,
) {
  const data = campaignPaybackSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const c = await lockCampaign(tx, actor, campaignId);
    await rememberPayment(tx, c.partnerOrgId, c.id, null, {
      partnerRef: data.reference,
      amountLe: data.amountLe,
    });
    const { lines, seen } = await shares(tx, c, data.amountLe);
    await farmersPaidFor(tx, c.id, data.amountLe);
    if (seen !== data.seen)
      throw new AppError("CONFLICT", "The shares changed meanwhile. Check them again.");
    // One statement: a campaign can have many backers.
    await tx.$executeRaw`
      UPDATE "Pledge" p SET "repaidLe" = p."repaidLe" + v.amount::numeric,
        status = CASE WHEN p."repaidLe" + v.amount::numeric >= p."amountLe"
          THEN 'REPAID'::"PledgeStatus" ELSE p.status END
      FROM unnest(${lines.map((l) => l.id)}::text[], ${lines.map((l) => l.amountLe)}::text[])
        AS v(id, amount)
      WHERE p.id = v.id`;
    await tx.pledgePayback.createMany({
      data: lines.map((l) => ({
        pledgeId: l.id,
        amountLe: l.amountLe,
        reference: data.reference,
        source: "PARTNER_STAFF" as const,
        createdById: actor.userId,
      })),
    });
    await audit(tx, {
      actor,
      action: "campaign.paid_back",
      entity: "Campaign",
      entityId: c.id,
      after: {
        amountLe: data.amountLe,
        partnerRef: data.reference,
        lines: lines.map((l) => ({ ref: l.ref, amountLe: l.amountLe })),
      },
    });
    return { backers: lines.length };
  });
}

/** Backers who did not get all their money back yet (without any return). */
export async function campaignOwed(campaignId: string, db: Reader = prisma) {
  const r = await db.pledge.aggregate({
    where: { campaignId, status: "CONFIRMED" },
    _count: true,
    _sum: { amountLe: true, repaidLe: true },
  });
  const owed = (r._sum.amountLe ?? new Prisma.Decimal(0)).minus(r._sum.repaidLe ?? 0);
  return { backers: r._count, owedLe: owed.toFixed(2) };
}
