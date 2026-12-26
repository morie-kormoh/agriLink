import "server-only";
import { Prisma, nextSequenceValue, prisma } from "@agrilink/db";
import type { ProviderResult } from "@agrilink/payments";
import { formatLe } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { z } from "zod";
import { audit } from "../audit";
import { recordManualRepayment } from "../credit/loans";
import { env } from "../env";
import { AppError, forbidden, notFound } from "../errors";
import { afterPremium } from "../insurance/policies";
import { applyPremium, premiumOutstanding } from "../insurance/premium";
import { recordContribution } from "../savings/groups";
import { notify } from "../notify/service";
import { activeAccountFor, tenkipayAdapter } from "./accounts";
import { paymentMode } from "./adapters";
import { accountCodes, postJournal } from "./ledger";

/**
 * Pay-ins through TenkiPay Checkout (module 04 §10): a farmer repays a loan or pays a group
 * contribution. The checkout session is created in the *receiving* organisation's TenkiPay account,
 * the link goes to the farmer by SMS, and the webhook (or a status check) applies the payment.
 */
export const createCollectionSchema = z.object({
  purpose: z.enum(["LOAN_REPAYMENT", "GROUP_CONTRIBUTION", "INSURANCE_PREMIUM"]),
  targetId: z.string().min(1),
  amountLe: z.coerce.number().positive().max(100_000_000),
  periodNo: z.coerce.number().int().min(1).max(520).optional(),
  farmerId: z.string().optional(),
});

export async function createCollection(
  actor: Actor,
  input: z.input<typeof createCollectionSchema>,
) {
  if (paymentMode() !== "tenkipay")
    throw new AppError("CONFLICT", "Pay links need TenkiPay (PAYMENT_PROVIDER_MODE=tenkipay).");
  const data = createCollectionSchema.parse(input);
  let payeeOrgId: string;
  let farmerId: string;
  let phone: string;
  let what: Record<"en" | "kri", string>;
  if (data.purpose === "LOAN_REPAYMENT") {
    const loan = await prisma.loan.findUnique({
      where: { id: data.targetId },
      include: { farmer: true, lenderOrg: true },
    });
    if (!loan) throw notFound("Loan");
    const own = actor.role === "FARMER" && actor.farmerId === loan.farmerId;
    const lender = can(actor, "loan.approve") && actor.orgId === loan.lenderOrgId;
    if (!own && !lender) throw forbidden();
    payeeOrgId = loan.lenderOrgId;
    farmerId = loan.farmerId;
    phone = loan.farmer.phone;
    what = {
      en: `loan ${loan.ref} (${loan.lenderOrg.name})`,
      kri: `lɔn ${loan.ref} (${loan.lenderOrg.name})`,
    };
  } else if (data.purpose === "INSURANCE_PREMIUM") {
    const policy = await prisma.policy.findUnique({
      where: { id: data.targetId },
      include: { farmer: true, product: { include: { insurerOrg: true } } },
    });
    if (!policy) throw notFound("Policy");
    if (actor.role !== "FARMER" || actor.farmerId !== policy.farmerId) throw forbidden();
    const left = await premiumOutstanding(prisma, policy.id);
    if (policy.premiumMode !== "SALES" || !left || left.lte(0))
      throw new AppError("CONFLICT", "There is no premium to pay for this cover.");
    if (!left.equals(data.amountLe))
      throw new AppError("VALIDATION", `Pay the full ${formatLe(left.toFixed(2))} that is left.`);
    payeeOrgId = policy.product.insurerOrgId;
    farmerId = policy.farmerId;
    phone = policy.farmer.phone;
    what = {
      en: `insurance ${policy.ref} (${policy.product.insurerOrg.name})`,
      kri: `inshɔrans ${policy.ref} (${policy.product.insurerOrg.name})`,
    };
  } else {
    const group = await prisma.savingsGroup.findUnique({ where: { id: data.targetId } });
    if (!group) throw notFound("Savings group");
    const fid = actor.role === "FARMER" ? actor.farmerId : data.farmerId;
    if (!fid || !data.periodNo) throw new AppError("VALIDATION", "Choose the member and period.");
    const member = await prisma.savingsGroupMember.findUnique({
      where: { groupId_farmerId: { groupId: group.id, farmerId: fid } },
      include: { farmer: true },
    });
    if (!member) throw new AppError("VALIDATION", "Not a member of this group.");
    if (
      actor.role !== "FARMER" &&
      !(can(actor, "group.manage") && actor.orgId === group.cooperativeId)
    )
      throw forbidden();
    payeeOrgId = group.cooperativeId;
    farmerId = fid;
    phone = member.farmer.phone;
    what = {
      en: `${group.name}, period ${data.periodNo}`,
      kri: `${group.name}, pɛriɔd ${data.periodNo}`,
    };
  }
  const account = await activeAccountFor(prisma, payeeOrgId);
  if (!account)
    throw new AppError(
      "CONFLICT",
      "The receiving organisation hasn't connected a TenkiPay account yet.",
    );

  const ref = `COL-${String(await nextSequenceValue(prisma, "collection")).padStart(6, "0")}`;
  const idempotencyKey = `collection:${ref}`;
  const collection = await prisma.collection.create({
    data: {
      ref,
      purpose: data.purpose,
      targetId: data.targetId,
      farmerId,
      payeeAccountId: account.id,
      amountLe: new Prisma.Decimal(data.amountLe),
      idempotencyKey,
      context: data.periodNo ? { periodNo: data.periodNo } : undefined,
      createdById: actor.userId,
    },
  });
  const base = env().APP_URL.replace(/\/$/, "");
  try {
    const session = await tenkipayAdapter(account).createCheckout({
      idempotencyKey,
      reference: idempotencyKey,
      amountLe: collection.amountLe.toFixed(2),
      successUrl: `${base}/pay/${ref}?result=paid`,
      cancelUrl: `${base}/pay/${ref}?result=cancelled`,
    });
    const updated = await prisma.collection.update({
      where: { id: collection.id },
      data: {
        sessionId: session.sessionId || null,
        checkoutUrl: session.checkoutUrl || null,
        providerStatus: session.providerStatus ?? null,
      },
    });
    await audit(prisma, {
      actor,
      action: "collection.created",
      entity: "Collection",
      entityId: collection.id,
      after: { ref, purpose: data.purpose, amountLe: collection.amountLe.toFixed(2) },
    });
    if (updated.checkoutUrl) {
      await notify({
        phone: phone,
        template: "pay.link",
        vars: {
          amount: formatLe(collection.amountLe.toFixed(2)),
          what,
          url: updated.checkoutUrl,
          ref,
        },
      });
    }
    return updated;
  } catch (e) {
    await prisma.collection.update({
      where: { id: collection.id },
      data: { status: "FAILED", lastError: (e as Error).message.slice(0, 300) },
    });
    throw new AppError("CONFLICT", "TenkiPay could not create the payment link. Try again.");
  }
}

/** The farmer paid the insurer directly by link: cover, ledger and (when too late) the refund. */
async function recordPremiumFromLink(
  policyId: string,
  amountLe: Prisma.Decimal,
  reference: string,
) {
  const effect = await prisma.$transaction(async (tx) => {
    const p = await tx.policy.findUniqueOrThrow({
      where: { id: policyId },
      include: { farmer: true },
    });
    const e = await applyPremium(tx, {
      policyId,
      amountLe,
      source: "PAY_LINK",
      reference,
      sentAt: new Date(),
    });
    const memo = `${p.ref} · ${reference}`;
    await postJournal(tx, [
      {
        accountCode: accountCodes.farmerWallet(p.farmer.agrilinkId),
        ownerType: "FARMER",
        ownerId: p.farmerId,
        name: `${p.farmer.fullName} wallet`,
        debitLe: amountLe.toFixed(2),
        memo,
      },
      {
        accountCode: accountCodes.policy(policyId),
        ownerType: "POLICY",
        ownerId: policyId,
        name: "Insurance",
        creditLe: amountLe.toFixed(2),
        memo,
      },
    ]);
    return e;
  });
  await afterPremium(effect);
}

/** Apply a checkout result (webhook or status check). Applies the payment exactly once. */
export async function applyCollectionResult(
  r: ProviderResult & { sessionId?: string; idempotencyKey?: string },
): Promise<boolean> {
  const c = await prisma.collection.findFirst({
    where: {
      OR: [
        ...(r.sessionId ? [{ sessionId: r.sessionId }] : []),
        ...(r.idempotencyKey ? [{ idempotencyKey: r.idempotencyKey }] : []),
      ],
    },
    include: { payeeAccount: true },
  });
  if (!c) return false;
  if (r.status === "PENDING") return true;
  if (r.status !== "SUCCESS") {
    await prisma.collection.updateMany({
      where: { id: c.id, status: { in: ["PENDING", "PROCESSING"] } },
      data: { status: "FAILED", providerStatus: r.providerStatus ?? null, completedAt: new Date() },
    });
    return true;
  }
  // Claim it so a webhook and a status check can't both apply the same payment.
  const claimed = await prisma.collection.updateMany({
    where: { id: c.id, appliedAt: null },
    data: {
      status: "SUCCESS",
      providerStatus: r.providerStatus ?? "ACSC",
      appliedAt: new Date(),
      completedAt: new Date(),
    },
  });
  if (claimed.count !== 1) return true;
  if (c.purpose === "MARKET_ORDER") {
    // SaloneFarm Market (module 14): the order becomes PAID and the pickup code goes out.
    const { markOrderPaid } = await import("../market/orders");
    try {
      await markOrderPaid(c.targetId, `TenkiPay ${c.ref}`);
      await prisma.collection.update({ where: { id: c.id }, data: { lastError: null } });
    } catch (e) {
      await prisma.collection.update({
        where: { id: c.id },
        data: { lastError: `Paid but not applied: ${(e as Error).message}`.slice(0, 300) },
      });
    }
    return true;
  }
  const amountLe = c.amountLe.toFixed(2);
  const reference = `TenkiPay ${c.ref}`;
  try {
    if (c.purpose === "LOAN_REPAYMENT") {
      const actor = {
        userId: c.createdById,
        role: "LENDER_ADMIN",
        orgId: c.payeeAccount.orgId,
      } as Actor;
      await recordManualRepayment(actor, c.targetId, { amountLe, reference });
    } else if (c.purpose === "INSURANCE_PREMIUM") {
      await recordPremiumFromLink(c.targetId, c.amountLe, reference);
    } else {
      const ctx = (c.context ?? {}) as { periodNo?: number };
      const actor = {
        userId: c.createdById,
        role: "COOP_ADMIN",
        orgId: c.payeeAccount.orgId,
      } as Actor;
      await recordContribution(actor, c.targetId, {
        farmerId: c.farmerId!,
        periodNo: ctx.periodNo ?? 1,
        amountLe,
        method: "MOBILE_MONEY",
        reference,
      });
    }
    await prisma.collection.update({ where: { id: c.id }, data: { lastError: null } });
  } catch (e) {
    // Money arrived but applying it failed (e.g. loan already repaid): keep it visible for staff.
    await prisma.collection.update({
      where: { id: c.id },
      data: { lastError: `Paid but not applied: ${(e as Error).message}`.slice(0, 300) },
    });
  }
  return true;
}

/** Ask TenkiPay for the session status (when a webhook is late or missing). */
export async function refreshCollection(actor: Actor, ref: string) {
  const c = await prisma.collection.findUnique({ where: { ref }, include: { payeeAccount: true } });
  if (!c) throw notFound("Payment");
  const allowed =
    actor.role === "SUPER_ADMIN" ||
    actor.orgId === c.payeeAccount.orgId ||
    (actor.role === "FARMER" && actor.farmerId === c.farmerId);
  if (!allowed) throw forbidden();
  if (c.sessionId && !c.appliedAt && c.status !== "FAILED") {
    const s = await tenkipayAdapter(c.payeeAccount).getCheckout?.(c.sessionId);
    if (s) await applyCollectionResult({ ...s, sessionId: c.sessionId });
  }
  return prisma.collection.findUniqueOrThrow({ where: { id: c.id } });
}

export async function listCollections(actor: Actor, opts: { farmerId?: string } = {}) {
  const where: Prisma.CollectionWhereInput =
    actor.role === "FARMER"
      ? { farmerId: actor.farmerId ?? "-" }
      : actor.role === "SUPER_ADMIN"
        ? opts.farmerId
          ? { farmerId: opts.farmerId }
          : {}
        : {
            payeeAccount: { orgId: actor.orgId ?? "-" },
            ...(opts.farmerId ? { farmerId: opts.farmerId } : {}),
          };
  return prisma.collection.findMany({ where, orderBy: { createdAt: "desc" }, take: 50 });
}
