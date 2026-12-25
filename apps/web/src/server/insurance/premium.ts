import "server-only";
import { type Db, Prisma, type Tx } from "@agrilink/db";

/** Premium bookkeeping used by the payment engine (module 04). No imports from there: no cycles. */

/** A premium goes after a loan repayment and before savings and dues. */
export const PREMIUM_PRIORITY = 10;

export async function premiumInFlight(db: Db, policyId: string) {
  const r = await db.paymentSplit.aggregate({
    where: {
      type: "INSURANCE_PREMIUM",
      targetId: policyId,
      status: { in: ["PENDING", "PROCESSING"] },
    },
    _sum: { amountLe: true },
  });
  return r._sum.amountLe ?? new Prisma.Decimal(0);
}

/** Still to pay, minus what is on its way. Null when the policy no longer takes premiums. */
export async function premiumOutstanding(db: Db, policyId: string, at = new Date()) {
  const p = await db.policy.findUnique({
    where: { id: policyId },
    include: { product: { select: { enrolBy: true } } },
  });
  if (!p || p.status !== "QUOTED" || p.product.enrolBy <= at) return null;
  const left = p.premiumLe.minus(p.premiumPaidLe).minus(await premiumInFlight(db, policyId));
  return Prisma.Decimal.max(left, 0);
}

export interface PremiumEffect {
  kind: "PREMIUM_PAID";
  policyId: string;
  farmerId: string;
  amountLe: string;
  activated: boolean;
  /** Money to send back: paid too late, or paid twice. */
  refundDue: boolean;
}

/** Record a confirmed premium. Cover starts when it is fully paid in time — never before. */
export async function applyPremium(
  tx: Tx,
  p: {
    policyId: string;
    amountLe: Prisma.Decimal;
    source: "HARVEST_SPLIT" | "LENDER" | "PAY_LINK";
    paymentId?: string;
    splitId?: string;
    reference?: string;
    /** When the money was sent; confirmation can take longer. */
    sentAt: Date;
  },
): Promise<PremiumEffect> {
  await tx.$queryRaw`SELECT id FROM "Policy" WHERE id = ${p.policyId} FOR UPDATE`;
  const policy = await tx.policy.findUniqueOrThrow({
    where: { id: p.policyId },
    include: { product: { select: { enrolBy: true } } },
  });
  await tx.premiumPayment.create({
    data: {
      policyId: policy.id,
      amountLe: p.amountLe,
      source: p.source,
      paymentId: p.paymentId ?? null,
      splitId: p.splitId ?? null,
      reference: p.reference ?? null,
    },
  });
  const paid = policy.premiumPaidLe.plus(p.amountLe);
  const full = policy.status === "QUOTED" && paid.gte(policy.premiumLe);
  const activated = full && p.sentAt < policy.product.enrolBy;
  const tooLate = full && !activated;
  await tx.policy.update({
    where: { id: policy.id },
    data: {
      premiumPaidLe: paid,
      ...(activated ? { status: "ACTIVE", activatedAt: new Date() } : {}),
      ...(tooLate ? { status: "LAPSED", closedAt: new Date() } : {}),
    },
  });
  if (full && policy.splitRuleId)
    await tx.splitRule.update({ where: { id: policy.splitRuleId }, data: { active: false } });
  const closed = tooLate || policy.status === "LAPSED" || policy.status === "CANCELLED";
  return {
    kind: "PREMIUM_PAID",
    policyId: policy.id,
    farmerId: policy.farmerId,
    amountLe: p.amountLe.toFixed(2),
    activated,
    refundDue: closed || paid.gt(policy.premiumLe),
  };
}
