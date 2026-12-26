import "server-only";
import {
  type Db,
  type MobileMoneyProvider,
  type PaymentType,
  Prisma,
  type ProviderCode,
  type SplitType,
  type Tx,
  nextSequenceValue,
  prisma,
} from "@agrilink/db";
import {
  type ProviderResult,
  ProviderNotConfiguredError,
  type WaterfallResult,
  type WaterfallRule,
  computeWaterfall,
  summariseSplits,
} from "@agrilink/payments";
import { PREMIUM_MAX_PCT } from "@agrilink/finance";
import { formatLe } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { emit } from "../events";
import { queue } from "../queues";
import { translateSplits } from "@agrilink/i18n";
import { notify } from "../notify/service";
import { activeAccountFor, currentEnvironment } from "./accounts";
import { adapterFor, adapterForInstruction, paymentMode, providerForWallet } from "./adapters";
import { premiumOutstanding } from "../insurance/premium";
import { onSplitSucceeded, type SplitEffect } from "./hooks";
import { type JournalLine, accountCodes, balanceOf, postJournal } from "./ledger";

export const MAX_ATTEMPTS = 5;
/** Wait before retry n (1-based): 1m, 5m, 15m, 1h, 6h */
const BACKOFF_MS = [60_000, 300_000, 900_000, 3_600_000, 21_600_000];
const POLL_MS = 2 * 60_000;
export const DUES_PRIORITY = 90;

export function backoffMs(attempt: number) {
  return BACKOFF_MS[Math.min(Math.max(attempt - 1, 0), BACKOFF_MS.length - 1)]!;
}

// ---------------------------------------------------------------------------
// Rules & preview
// ---------------------------------------------------------------------------

/** Active split rules for a farmer + the co-op dues rule derived from co-op settings. */
export async function farmerRules(
  db: Db,
  farmer: { id: string; cooperativeId: string | null },
  at = new Date(),
): Promise<WaterfallRule[]> {
  const rows = await db.splitRule.findMany({
    where: {
      farmerId: farmer.id,
      active: true,
      validFrom: { lte: at },
      OR: [{ validTo: null }, { validTo: { gt: at } }],
    },
    orderBy: { priority: "asc" },
  });
  const rules: WaterfallRule[] = [];
  for (const r of rows) {
    if (r.type === "FARMER_WALLET" || r.type === "DEALER_SETTLEMENT") continue;
    let outstandingLe: string | null = null;
    let maxPct: string | null = null;
    if (r.mode === "OUTSTANDING_BALANCE") {
      if (r.targetType === "LOAN") {
        const loan = await loanOutstanding(db, r.targetId);
        if (!loan || loan.outstanding.lte(0)) continue;
        outstandingLe = loan.outstanding.toFixed(2);
        maxPct = loan.maxPct;
      } else if (r.targetType === "POLICY") {
        const left = await premiumOutstanding(db, r.targetId, at);
        if (!left || left.lte(0)) continue;
        outstandingLe = left.toFixed(2);
        maxPct = String(PREMIUM_MAX_PCT);
      } else {
        outstandingLe = r.value?.toString() ?? "0";
      }
    }
    rules.push({
      id: r.id,
      type: r.type as WaterfallRule["type"],
      priority: r.priority,
      mode: r.mode,
      value: r.mode === "OUTSTANDING_BALANCE" ? null : (r.value?.toString() ?? null),
      outstandingLe,
      maxPct,
      ofGross: r.ofGross,
      capLe: r.capLe?.toString() ?? null,
      targetType: r.targetType,
      targetId: r.targetId,
    });
  }

  if (farmer.cooperativeId) {
    const coop = await db.cooperative.findUnique({ where: { orgId: farmer.cooperativeId } });
    if (coop?.duesPct && coop.duesPct.gt(0)) {
      rules.push({
        id: `dues:${coop.orgId}`,
        type: "COOP_DUES",
        priority: DUES_PRIORITY,
        mode: "PERCENT",
        value: coop.duesPct.toString(),
        ofGross: true,
        targetType: "COOPERATIVE",
        targetId: coop.orgId,
      });
    } else if (coop?.duesFlatLe && coop.duesFlatLe.gt(0)) {
      rules.push({
        id: `dues:${coop.orgId}`,
        type: "COOP_DUES",
        priority: DUES_PRIORITY,
        mode: "FIXED",
        value: coop.duesFlatLe.toString(),
        targetType: "COOPERATIVE",
        targetId: coop.orgId,
      });
    }
  }
  return rules;
}

const ACTIVE_LOAN = ["DISBURSED", "REPAYING", "LATE", "RESTRUCTURED", "DEFAULTED"];

/**
 * What is still owed on a loan, minus repayments already on their way (splits created but not yet confirmed),
 * so two payments approved close together never collect the same balance twice.
 */
export async function loanOutstanding(db: Db, loanId: string) {
  const loan = await db.loan.findUnique({
    where: { id: loanId },
    include: { product: { select: { maxRepaymentPctPerSale: true } } },
  });
  if (!loan || !ACTIVE_LOAN.includes(loan.status) || !loan.totalDueLe) return null;
  const inflight = await db.paymentSplit.aggregate({
    where: { type: "LOAN_REPAYMENT", targetId: loanId, status: { in: ["PENDING", "PROCESSING"] } },
    _sum: { amountLe: true },
  });
  const outstanding = loan.totalDueLe.minus(loan.repaidLe).minus(inflight._sum.amountLe ?? 0);
  return {
    outstanding: Prisma.Decimal.max(outstanding, 0),
    maxPct: loan.product.maxRepaymentPctPerSale.toString(),
  };
}

export async function previewWaterfall(
  actor: Actor,
  farmerId: string,
  grossLe: string,
): Promise<WaterfallResult & { walletMissing: boolean }> {
  if (
    !can(actor, "purchase.create") &&
    !can(actor, "payment.approve") &&
    !can(actor, "payment.read")
  )
    throw forbidden();
  const farmer = await prisma.farmer.findUnique({
    where: { id: farmerId },
    include: { wallets: { where: { isPrimary: true }, take: 1 } },
  });
  if (!farmer) throw notFound("Farmer");
  if (actor.role === "FARMER" && actor.farmerId !== farmer.id) throw forbidden();
  if (
    (actor.role === "COOP_ADMIN" || actor.role === "COOP_STAFF" || actor.role === "AGENT") &&
    farmer.cooperativeId !== actor.orgId
  )
    throw forbidden();
  const wallet = farmer.wallets[0];
  const result = computeWaterfall(grossLe, await farmerRules(prisma, farmer), {
    targetType: "WALLET",
    targetId: wallet?.id ?? "NONE",
  });
  return { ...result, walletMissing: !wallet };
}

// ---------------------------------------------------------------------------
// Creating payments
// ---------------------------------------------------------------------------

type Payer = {
  orgId: string;
  provider: MobileMoneyProvider | null;
  account: string;
  /** The payer's TenkiPay account (TenkiPay mode) */
  payerAccountId: string | null;
};

async function payerFunding(db: Db, orgId: string): Promise<Payer> {
  if (paymentMode() === "tenkipay") {
    const acct = await activeAccountFor(db, orgId);
    if (!acct)
      throw new AppError(
        "CONFLICT",
        "Connect your organisation's TenkiPay account before paying (Settings → Payments).",
      );
    return {
      orgId,
      provider: "TENKIPAY",
      account: acct.walletNumber ?? `TENKIPAY-${acct.id}`,
      payerAccountId: acct.id,
    };
  }
  // Sequential on purpose: `db` is often a transaction, which runs one query at a time.
  const s =
    (await db.cooperative.findUnique({ where: { orgId } })) ??
    (await db.buyer.findUnique({ where: { orgId } })) ??
    (await db.financialInstitution.findUnique({ where: { orgId } })) ??
    (await db.partnerProfile.findUnique({ where: { orgId } }));
  return {
    orgId,
    provider: s?.fundingProvider ?? null,
    account: s?.fundingAccount ?? `FUND-${orgId}`,
    payerAccountId: null,
  };
}

/** An organisation receives TenkiPay transfers in its TenkiPay wallet when it has connected one. */
async function orgTenkiPayWallet(db: Db, orgId: string | null | undefined) {
  if (paymentMode() !== "tenkipay") return null;
  const acct = await activeAccountFor(db, orgId);
  return acct?.walletNumber
    ? { account: acct.walletNumber, provider: "TENKIPAY" as const, orgId: orgId ?? null }
    : null;
}

/** Provider fields for one instruction. Dues the paying co-op keeps need no transfer (INTERNAL). */
function instructionFields(
  payer: Payer,
  dest: { account: string; provider: MobileMoneyProvider | null; orgId?: string | null },
  type: SplitType,
) {
  const retained = type === "COOP_DUES" && dest.orgId != null && dest.orgId === payer.orgId;
  const provider: ProviderCode = retained ? "INTERNAL" : providerForWallet(dest.provider);
  return {
    provider,
    network: retained ? null : (dest.provider ?? null),
    environment:
      provider === "TENKIPAY"
        ? currentEnvironment()
        : provider === "INTERNAL"
          ? paymentMode() === "tenkipay"
            ? currentEnvironment()
            : ("MOCK" as const)
          : ("MOCK" as const),
    payerAccountId: provider === "TENKIPAY" ? payer.payerAccountId : null,
  };
}

async function destinationFor(
  db: Db,
  type: SplitType,
  targetId: string,
): Promise<{ account: string; provider: MobileMoneyProvider | null; orgId?: string | null }> {
  switch (type) {
    case "FARMER_WALLET": {
      const w = await db.wallet.findUniqueOrThrow({ where: { id: targetId } });
      return { account: w.msisdn, provider: w.provider };
    }
    case "COOP_DUES": {
      const tp = await orgTenkiPayWallet(db, targetId);
      if (tp) return tp;
      const c = await db.cooperative.findUnique({ where: { orgId: targetId } });
      return {
        orgId: targetId,
        account: c?.fundingAccount ?? `DUES-${targetId}`,
        provider: c?.fundingProvider ?? null,
      };
    }
    case "SAVINGS": {
      // Savings are held by the licensed custodian: the farmer's sub-account, else the pooled custodial account.
      const a = await db.savingsAccount.findUnique({
        where: { id: targetId },
        include: {
          product: { include: { custodian: { include: { financialInstitution: true } } } },
        },
      });
      const fi = a?.product.custodian.financialInstitution;
      const tp = await orgTenkiPayWallet(db, a?.product.custodian.id);
      if (tp) return tp;
      return {
        orgId: a?.product.custodian.id ?? null,
        account: a?.custodianAccountRef ?? fi?.savingsAccount ?? `SAVINGS-${a?.ref ?? targetId}`,
        provider: fi?.fundingProvider ?? null,
      };
    }
    case "LOAN_REPAYMENT": {
      const loan = await db.loan.findUnique({
        where: { id: targetId },
        include: { lenderOrg: { include: { financialInstitution: true } } },
      });
      const fi = loan?.lenderOrg.financialInstitution;
      const tp = await orgTenkiPayWallet(db, loan?.lenderOrgId);
      if (tp) return tp;
      return {
        orgId: loan?.lenderOrgId ?? null,
        account: fi?.collectionAccount ?? fi?.fundingAccount ?? `LOAN-${loan?.ref ?? targetId}`,
        provider: fi?.fundingProvider ?? null,
      };
    }
    case "DEALER_SETTLEMENT": {
      const d = await db.agroDealer.findUniqueOrThrow({ where: { id: targetId } });
      return { account: d.payoutMsisdn, provider: d.payoutProvider };
    }
    case "INSURANCE_PREMIUM": {
      // The licensed insurer's own account (module 12).
      const p = await db.policy.findUnique({
        where: { id: targetId },
        include: {
          product: { include: { insurerOrg: { include: { partnerProfile: true } } } },
        },
      });
      const insurer = p?.product.insurerOrg;
      const tp = await orgTenkiPayWallet(db, insurer?.id);
      if (tp) return tp;
      return {
        orgId: insurer?.id ?? null,
        account: insurer?.partnerProfile?.fundingAccount ?? `INSURANCE-${p?.ref ?? targetId}`,
        provider: insurer?.partnerProfile?.fundingProvider ?? null,
      };
    }
    default:
      return { account: `${type}-${targetId}`, provider: null };
  }
}

/**
 * Create the payment for an approved purchase (idempotent on the purchase).
 * Each split becomes one provider instruction straight from the payer to its destination — SaloneFarm never pools funds.
 */
export async function createPaymentForPurchase(tx: Tx, purchaseId: string, approvedById: string) {
  const idempotencyKey = `purchase:${purchaseId}`;
  const existing = await tx.payment.findUnique({ where: { idempotencyKey } });
  if (existing) return existing;

  const purchase = await tx.purchase.findUniqueOrThrow({
    where: { id: purchaseId },
    include: {
      farmer: { include: { wallets: { where: { isPrimary: true }, take: 1 } } },
      crop: true,
    },
  });
  const wallet = purchase.farmer.wallets[0];
  if (!wallet)
    throw new AppError(
      "VALIDATION",
      `${purchase.farmer.fullName} has no mobile money wallet. Add one before paying.`,
    );

  const wf = computeWaterfall(purchase.netLe.toString(), await farmerRules(tx, purchase.farmer), {
    targetType: "WALLET",
    targetId: wallet.id,
  });
  const payer = await payerFunding(tx, purchase.buyerOrgId);
  const ref = `PAY-${String(await nextSequenceValue(tx, "payment")).padStart(6, "0")}`;
  const narration = `SaloneFarm ${purchase.ref} ${purchase.crop.name}`;

  const splitsData = [];
  for (const s of wf.splits) {
    const dest = await destinationFor(tx, s.type, s.targetId);
    const amount = new Prisma.Decimal(s.amountLe);
    splitsData.push({
      order: s.order,
      type: s.type,
      amountLe: amount,
      targetType: s.targetType,
      targetId: s.targetId,
      status: amount.gt(0) ? ("PENDING" as const) : ("SUCCESS" as const),
      instructions: amount.gt(0)
        ? {
            create: [
              {
                ...instructionFields(payer, dest, s.type),
                fromAccount: payer.account,
                toAccount: dest.account,
                amountLe: amount,
                narration,
                idempotencyKey: `${idempotencyKey}:split:${s.order}`,
              },
            ],
          }
        : undefined,
    });
  }

  const payment = await tx.payment.create({
    data: {
      ref,
      type: "BUYER_TO_FARMER",
      purchaseId,
      payerOrgId: purchase.buyerOrgId,
      farmerId: purchase.farmerId,
      grossLe: purchase.netLe,
      idempotencyKey,
      approvedById,
      explanation: wf as unknown as Prisma.InputJsonValue,
      splits: { create: splitsData },
    },
  });
  await tx.purchase.update({ where: { id: purchaseId }, data: { status: "PAYMENT_PENDING" } });
  await audit(tx, {
    actor: { userId: approvedById, role: "COOP_ADMIN", orgId: purchase.buyerOrgId },
    action: "payment.created",
    entity: "Payment",
    entityId: payment.id,
    after: {
      ref,
      purchase: purchase.ref,
      grossLe: purchase.netLe,
      splits: wf.splits.map((s) => ({ type: s.type, amountLe: s.amountLe })),
    },
  });
  return payment;
}

/**
 * A single transfer that is not a purchase: savings release / early withdrawal (custodian → farmer),
 * voucher settlement (lender → agro-dealer). Idempotent on `idempotencyKey`.
 */
export async function createDirectPayment(
  tx: Tx,
  p: {
    type: PaymentType;
    payerOrgId: string;
    farmerId?: string | null;
    amountLe: string;
    idempotencyKey: string;
    split: { type: SplitType; targetType: string; targetId: string };
    narration: string;
    /** Ledger account to debit instead of the payer's funding account */
    sourceAccountCode?: string | null;
    /** Pay from this account instead of the payer's funding account */
    fromAccount?: string | null;
    context?: Record<string, unknown>;
    approvedById?: string | null;
    explanation?: string;
  },
) {
  const existing = await tx.payment.findUnique({ where: { idempotencyKey: p.idempotencyKey } });
  if (existing) return existing;
  const amount = new Prisma.Decimal(p.amountLe);
  if (amount.lte(0)) throw new AppError("VALIDATION", "Amount must be more than 0.");
  const payer = await payerFunding(tx, p.payerOrgId);
  const dest = await destinationFor(tx, p.split.type, p.split.targetId);
  const ref = `PAY-${String(await nextSequenceValue(tx, "payment")).padStart(6, "0")}`;
  return tx.payment.create({
    data: {
      ref,
      type: p.type,
      payerOrgId: p.payerOrgId,
      farmerId: p.farmerId ?? null,
      grossLe: amount,
      idempotencyKey: p.idempotencyKey,
      approvedById: p.approvedById ?? null,
      sourceAccountCode: p.sourceAccountCode ?? null,
      context: (p.context ?? {}) as Prisma.InputJsonValue,
      explanation: {
        grossLe: amount.toFixed(2),
        splits: [
          {
            order: 1,
            type: p.split.type,
            amountLe: amount.toFixed(2),
            targetType: p.split.targetType,
            targetId: p.split.targetId,
            ruleId: null,
            explanation: p.explanation ?? p.narration,
          },
        ],
        farmerLe: p.split.type === "FARMER_WALLET" ? amount.toFixed(2) : "0.00",
        deductedLe: "0.00",
        floorApplied: false,
      } as Prisma.InputJsonValue,
      splits: {
        create: [
          {
            order: 1,
            type: p.split.type,
            amountLe: amount,
            targetType: p.split.targetType,
            targetId: p.split.targetId,
            instructions: {
              create: [
                {
                  ...instructionFields(payer, dest, p.split.type),
                  fromAccount: p.fromAccount ?? payer.account,
                  toAccount: dest.account,
                  amountLe: amount,
                  narration: p.narration,
                  idempotencyKey: `${p.idempotencyKey}:split:1`,
                },
              ],
            },
          },
        ],
      },
    },
  });
}

/** Execute now (default) or hand to the worker (PAYMENT_EXECUTION=queue). */
export async function dispatchPayments(paymentIds: string[]) {
  if (!paymentIds.length) return;
  if (process.env.PAYMENT_EXECUTION === "queue") {
    await Promise.all(
      paymentIds.map((id) =>
        queue("payments").add("execute", { paymentId: id }, { jobId: `execute:${id}` }),
      ),
    );
    return;
  }
  for (const id of paymentIds) {
    try {
      await executePayment(id);
    } catch (e) {
      console.error("[payments] execute failed", id, e);
    }
  }
}

// ---------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------

export async function executePayment(paymentId: string, opts: { force?: boolean } = {}) {
  const due = await prisma.providerInstruction.findMany({
    where: {
      split: { paymentId },
      status: "PENDING",
      ...(opts.force ? {} : { nextAttemptAt: { lte: new Date() } }),
    },
    orderBy: { split: { order: "asc" } },
  });
  for (const inst of due) await runInstruction(inst.id);
  return maybeCompletePayment(paymentId);
}

async function runInstruction(instructionId: string) {
  // Claim atomically so two workers never send the same instruction at once.
  const claimed = await prisma.providerInstruction.updateMany({
    where: { id: instructionId, status: "PENDING" },
    data: {
      status: "PROCESSING",
      attempts: { increment: 1 },
      nextAttemptAt: new Date(Date.now() + POLL_MS),
    },
  });
  if (claimed.count !== 1) return;
  const inst = await prisma.providerInstruction.findUniqueOrThrow({ where: { id: instructionId } });

  let result: ProviderResult | null = null;
  try {
    const adapter = await adapterForInstruction(inst);
    // Never re-send without asking the provider first (avoids double payment).
    if (inst.attempts > 1 || inst.providerRef) {
      const status = await adapter.getStatus({
        providerRef: inst.providerRef,
        idempotencyKey: inst.idempotencyKey,
      });
      if (status && (status.status === "SUCCESS" || status.status === "PENDING")) result = status;
    }
    if (!result) {
      const request = {
        idempotencyKey: inst.idempotencyKey,
        from: inst.fromAccount,
        to: inst.toAccount,
        amountLe: inst.amountLe.toFixed(2),
        narration: inst.narration,
        network: inst.network,
      };
      await prisma.providerInstruction.update({
        where: { id: inst.id },
        data: { requestPayload: request },
      });
      result = await adapter.disburse(request);
    }
  } catch (e) {
    result = {
      status: "FAILED",
      errorCode:
        e instanceof ProviderNotConfiguredError ? "PROVIDER_NOT_CONFIGURED" : "ADAPTER_ERROR",
      error: (e as Error).message,
      retryable: !(e instanceof ProviderNotConfiguredError),
    };
  }
  await applyResult(inst.id, result);
}

const FINAL = new Set(["SUCCESS", "FAILED", "CANCELLED"]);

/** Apply a provider result to an instruction (from a send, a status poll or a callback). Idempotent. */
export async function applyResult(instructionId: string, incoming: ProviderResult) {
  let result = incoming;
  const effect = await prisma.$transaction(async (tx): Promise<SplitEffect | null> => {
    // Lock the row so a callback and a poll can't both post the same transfer.
    await tx.$queryRaw`SELECT id FROM "ProviderInstruction" WHERE id = ${instructionId} FOR UPDATE`;
    const inst = await tx.providerInstruction.findUniqueOrThrow({
      where: { id: instructionId },
      include: { split: { include: { payment: true } } },
    });
    if (result.status === "REVERSED") {
      if (inst.status !== "SUCCESS") {
        // Reversed before we saw success: nothing was posted, treat it as a failure.
        result = { ...result, status: "FAILED", retryable: false, errorCode: "REVERSED" };
      } else {
        await reverseInstruction(tx, inst, result);
        return null;
      }
    }
    if (FINAL.has(inst.status)) return null;

    const raw = (result.raw ?? result) as Prisma.InputJsonValue;
    const extra = {
      ...(result.providerStatus ? { providerStatus: result.providerStatus } : {}),
      ...(result.feeLe ? { providerFeeLe: new Prisma.Decimal(result.feeLe) } : {}),
    };
    if (result.status === "SUCCESS") {
      await tx.providerInstruction.update({
        where: { id: inst.id },
        data: {
          status: "SUCCESS",
          providerRef: result.providerRef ?? inst.providerRef,
          responsePayload: raw,
          lastError: null,
          ...extra,
        },
      });
      await tx.paymentSplit.update({ where: { id: inst.splitId }, data: { status: "SUCCESS" } });
      await postJournal(
        tx,
        await journalFor(
          tx,
          inst.split.payment,
          inst.split,
          inst.amountLe.toFixed(2),
          inst.providerRef ?? result.providerRef,
        ),
        inst.split.paymentId,
      );
      // Savings credits, loan repayments, releases and dealer settlements update in the same transaction as the ledger.
      return onSplitSucceeded(tx, inst.split.payment, inst.split);
    } else if (result.status === "PENDING") {
      await tx.providerInstruction.update({
        where: { id: inst.id },
        data: {
          status: "PROCESSING",
          providerRef: result.providerRef ?? inst.providerRef,
          responsePayload: raw,
          nextAttemptAt: new Date(Date.now() + POLL_MS),
          ...extra,
        },
      });
      await tx.paymentSplit.update({ where: { id: inst.splitId }, data: { status: "PROCESSING" } });
    } else {
      const retry = result.retryable !== false && inst.attempts < MAX_ATTEMPTS;
      await tx.providerInstruction.update({
        where: { id: inst.id },
        data: {
          status: retry ? "PENDING" : "FAILED",
          retryable: retry,
          providerRef: result.providerRef ?? inst.providerRef,
          lastError: `${result.errorCode ?? "FAILED"}: ${result.error ?? ""}`.trim(),
          responsePayload: raw,
          ...extra,
          nextAttemptAt: new Date(Date.now() + backoffMs(inst.attempts)),
        },
      });
      await tx.paymentSplit.update({
        where: { id: inst.splitId },
        data: { status: retry ? "PENDING" : "FAILED" },
      });
    }
    return null;
  });
  if (effect) await emit("split.succeeded", effect);
}

async function journalFor(
  tx: Tx,
  payment: { payerOrgId: string | null; ref: string; sourceAccountCode: string | null },
  split: { type: SplitType; targetId: string },
  amountLe: string,
  providerRef?: string | null,
): Promise<JournalLine[]> {
  const memo = `${payment.ref}${providerRef ? ` · ${providerRef}` : ""}`;
  const payerId = payment.payerOrgId ?? "platform";
  const debit: JournalLine = payment.sourceAccountCode
    ? {
        accountCode: payment.sourceAccountCode,
        ownerType: payment.sourceAccountCode.split(":")[0]!,
        ownerId: payment.sourceAccountCode.split(":")[1] ?? payerId,
        name: "Source account",
        debitLe: amountLe,
        memo,
      }
    : {
        accountCode: accountCodes.funding(payerId),
        ownerType: "ORG",
        ownerId: payerId,
        name: "Payer funding",
        debitLe: amountLe,
        memo,
      };
  let credit: JournalLine;
  switch (split.type) {
    case "FARMER_WALLET": {
      const w = await tx.wallet.findUniqueOrThrow({
        where: { id: split.targetId },
        include: { farmer: true },
      });
      credit = {
        accountCode: accountCodes.farmerWallet(w.farmer.agrilinkId),
        ownerType: "FARMER",
        ownerId: w.farmerId,
        name: `${w.farmer.fullName} wallet`,
        creditLe: amountLe,
        memo,
      };
      break;
    }
    case "COOP_DUES":
      credit = {
        accountCode: accountCodes.coopDues(split.targetId),
        ownerType: "ORG",
        ownerId: split.targetId,
        name: "Co-op dues",
        creditLe: amountLe,
        memo,
      };
      break;
    case "SAVINGS":
      credit = {
        accountCode: accountCodes.savings(split.targetId),
        ownerType: "SAVINGS",
        ownerId: split.targetId,
        name: "Savings",
        creditLe: amountLe,
        memo,
      };
      break;
    case "LOAN_REPAYMENT":
      credit = {
        accountCode: accountCodes.loan(split.targetId),
        ownerType: "LOAN",
        ownerId: split.targetId,
        name: "Loan repayments",
        creditLe: amountLe,
        memo,
      };
      break;
    case "DEALER_SETTLEMENT":
      credit = {
        accountCode: accountCodes.dealer(split.targetId),
        ownerType: "DEALER",
        ownerId: split.targetId,
        name: "Agro-dealer settlements",
        creditLe: amountLe,
        memo,
      };
      break;
    default:
      credit = {
        accountCode: accountCodes.policy(split.targetId),
        ownerType: "POLICY",
        ownerId: split.targetId,
        name: "Insurance",
        creditLe: amountLe,
        memo,
      };
  }
  return [debit, credit];
}

/** Recompute payment + purchase status from the splits; send the farmer receipt once. */
export async function maybeCompletePayment(paymentId: string) {
  const payment = await prisma.payment.findUniqueOrThrow({
    where: { id: paymentId },
    include: {
      splits: { orderBy: { order: "asc" } },
      purchase: { include: { crop: true, buyerOrg: true, farmer: { include: { user: true } } } },
    },
  });
  const st = payment.splits.map((s) => s.status);
  const allSuccess = st.every((s) => s === "SUCCESS");
  const active = st.some((s) => s === "PENDING" || s === "PROCESSING");
  const anySuccess = st.some((s) => s === "SUCCESS");
  const started = st.some((s) => s !== "PENDING");
  const status = allSuccess
    ? "SUCCESS"
    : active
      ? started
        ? "PROCESSING"
        : "PENDING"
      : anySuccess
        ? "PARTIAL"
        : "FAILED";
  const final = !active;
  const farmerSplit = payment.splits.find((s) => s.type === "FARMER_WALLET");

  if (status !== payment.status) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status, completedAt: final ? new Date() : null },
    });
  }
  if (payment.purchase) {
    const pStatus =
      farmerSplit?.status === "SUCCESS"
        ? "PAID"
        : final && farmerSplit?.status === "FAILED"
          ? "PAYMENT_FAILED"
          : "PAYMENT_PENDING";
    if (payment.purchase.status !== pStatus && payment.purchase.status !== "CANCELLED") {
      await prisma.purchase.update({
        where: { id: payment.purchase.id },
        data: { status: pStatus },
      });
    }
  }

  // Farmer receipt, exactly once, as soon as their own money has arrived.
  if (farmerSplit?.status === "SUCCESS" && !payment.receiptSentAt && payment.purchase) {
    const marked = await prisma.payment.updateMany({
      where: { id: payment.id, receiptSentAt: null },
      data: { receiptSentAt: new Date() },
    });
    if (marked.count === 1) {
      const p = payment.purchase;
      const wf = payment.explanation as unknown as WaterfallResult | null;
      const breakdown = wf
        ? summariseSplits(wf)
        : `You ${formatLe(farmerSplit.amountLe.toString())}`;
      await notify({
        phone: p.farmer.phone,
        template: "payment.receipt",
        vars: {
          org: p.buyerOrg.name,
          net: formatLe(p.netLe.toString()),
          qty: `${p.quantity.toString()}${p.unit}`,
          crop: p.crop.name,
          breakdown: { en: breakdown, kri: translateSplits(breakdown) },
          ref: payment.ref,
        },
        dedupeKey: `payment.receipt:${payment.ref}`,
      });
    }
  }

  if (final && status !== payment.status) {
    await emit("payment.completed", {
      paymentId: payment.id,
      status: status as "SUCCESS" | "PARTIAL" | "FAILED",
    });
  }
  return { status, final };
}

/** Retries and status polls (called by the worker every minute via the internal API). */
export async function processDueInstructions(limit = 100) {
  const now = new Date();
  // Provider said PENDING: poll for the final status.
  const polling = await prisma.providerInstruction.findMany({
    where: { status: "PROCESSING", nextAttemptAt: { lte: now } },
    take: limit,
    include: { split: { select: { paymentId: true } } },
  });
  for (const inst of polling) {
    const claimed = await prisma.providerInstruction.updateMany({
      where: { id: inst.id, status: "PROCESSING", nextAttemptAt: inst.nextAttemptAt },
      data: { nextAttemptAt: new Date(Date.now() + POLL_MS) },
    });
    if (claimed.count !== 1) continue;
    try {
      const res = await (
        await adapterForInstruction(inst)
      ).getStatus({
        providerRef: inst.providerRef,
        idempotencyKey: inst.idempotencyKey,
      });
      if (res) await applyResult(inst.id, res);
      else
        await prisma.providerInstruction.update({
          where: { id: inst.id },
          data: { status: "PENDING" },
        }); // provider never got it: resend same key
    } catch (e) {
      console.warn("[payments] status poll failed", inst.id, (e as Error).message);
    }
  }
  const due = await prisma.providerInstruction.findMany({
    where: { status: "PENDING", nextAttemptAt: { lte: now } },
    take: limit,
    select: { split: { select: { paymentId: true } } },
  });
  const paymentIds = [
    ...new Set([...due.map((d) => d.split.paymentId), ...polling.map((p) => p.split.paymentId)]),
  ];
  for (const id of paymentIds) await executePayment(id);
  return { polled: polling.length, payments: paymentIds.length };
}

// ---------------------------------------------------------------------------
// Callbacks
// ---------------------------------------------------------------------------

export async function handleProviderCallback(
  code: ProviderCode,
  headers: Record<string, string>,
  rawBody: string,
) {
  const adapter = adapterFor(code);
  const signatureOk = adapter.verifyCallback(headers, rawBody);
  // Store raw first — callbacks are evidence.
  const cb = await prisma.providerCallback.create({
    data: { provider: code, headers, body: rawBody, signatureOk },
  });
  if (!signatureOk) {
    await prisma.providerCallback.update({
      where: { id: cb.id },
      data: { error: "Invalid signature" },
    });
    throw new AppError("UNAUTHENTICATED", "Invalid signature");
  }
  const parsed = adapter.parseCallback(rawBody);
  const inst = parsed
    ? await prisma.providerInstruction.findFirst({
        where: {
          OR: [
            ...(parsed.idempotencyKey ? [{ idempotencyKey: parsed.idempotencyKey }] : []),
            ...(parsed.providerRef ? [{ providerRef: parsed.providerRef }] : []),
          ],
        },
        include: { split: true },
      })
    : null;
  if (!parsed || !inst) {
    await prisma.providerCallback.update({
      where: { id: cb.id },
      data: { error: parsed ? "Unknown transfer" : "Unparseable body", processedAt: new Date() },
    });
    return { ok: false };
  }
  await applyResult(inst.id, parsed);
  await maybeCompletePayment(inst.split.paymentId);
  await prisma.providerCallback.update({ where: { id: cb.id }, data: { processedAt: new Date() } });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Admin actions
// ---------------------------------------------------------------------------

export async function retryInstruction(actor: Actor, instructionId: string) {
  if (!can(actor, "payment.admin")) throw forbidden();
  const inst = await prisma.providerInstruction.findUnique({
    where: { id: instructionId },
    include: { split: true },
  });
  if (!inst) throw notFound("Instruction");
  if (inst.status !== "FAILED")
    throw new AppError("CONFLICT", "Only failed instructions can be retried.");
  if (inst.split.type === "INSURANCE_PREMIUM") {
    const p = await prisma.policy.findUnique({ where: { id: inst.split.targetId } });
    if (p?.status !== "QUOTED")
      throw new AppError("CONFLICT", "This cover has already ended, so its premium is not sent.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.providerInstruction.update({
      where: { id: inst.id },
      data: { status: "PENDING", retryable: true, nextAttemptAt: new Date() },
    });
    await tx.paymentSplit.update({ where: { id: inst.splitId }, data: { status: "PENDING" } });
    await audit(tx, {
      actor,
      action: "payment.instruction_retried",
      entity: "ProviderInstruction",
      entityId: inst.id,
    });
  });
  return executePayment(inst.split.paymentId, { force: true });
}

export async function markInstructionFailed(actor: Actor, instructionId: string, reason: string) {
  if (!can(actor, "payment.admin")) throw forbidden();
  const inst = await prisma.providerInstruction.findUnique({
    where: { id: instructionId },
    include: { split: true },
  });
  if (!inst) throw notFound("Instruction");
  if (FINAL.has(inst.status)) throw new AppError("CONFLICT", "Instruction is already final.");
  await prisma.$transaction(async (tx) => {
    await tx.providerInstruction.update({
      where: { id: inst.id },
      data: { status: "FAILED", retryable: false, lastError: `MANUAL: ${reason}` },
    });
    await tx.paymentSplit.update({ where: { id: inst.splitId }, data: { status: "FAILED" } });
    await audit(tx, {
      actor,
      action: "payment.instruction_failed_manually",
      entity: "ProviderInstruction",
      entityId: inst.id,
      after: { reason },
    });
  });
  return maybeCompletePayment(inst.split.paymentId);
}

export async function listInstructions(actor: Actor, status?: "FAILED" | "PENDING" | "PROCESSING") {
  if (!can(actor, "payment.admin")) throw forbidden();
  return prisma.providerInstruction.findMany({
    where: status ? { status } : { status: { in: ["FAILED", "PENDING", "PROCESSING"] } },
    orderBy: { updatedAt: "desc" },
    take: 200,
    include: { split: { include: { payment: { select: { ref: true, id: true } } } } },
  });
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

export function paymentScope(actor: Actor): Prisma.PaymentWhereInput {
  if (!can(actor, "payment.read")) throw forbidden();
  if (actor.role === "SUPER_ADMIN") return {};
  if (actor.role === "FARMER") return { farmerId: actor.farmerId ?? "__none__" };
  if (!actor.orgId) throw forbidden();
  return { payerOrgId: actor.orgId };
}

export async function listPayments(
  actor: Actor,
  opts: { status?: string; page?: number; pageSize?: number } = {},
) {
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 25;
  const where: Prisma.PaymentWhereInput = {
    ...paymentScope(actor),
    ...(opts.status ? { status: opts.status as Prisma.PaymentWhereInput["status"] } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        splits: { orderBy: { order: "asc" } },
        purchase: {
          select: {
            ref: true,
            farmer: { select: { fullName: true, agrilinkId: true } },
            crop: { select: { name: true } },
          },
        },
      },
    }),
  ]);
  return { total, items, page, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getPayment(actor: Actor, id: string) {
  const payment = await prisma.payment.findFirst({
    where: { AND: [{ id }, paymentScope(actor)] },
    include: {
      splits: { orderBy: { order: "asc" }, include: { instructions: true } },
      purchase: { include: { farmer: true, crop: true, buyerOrg: true } },
    },
  });
  if (!payment) throw notFound("Payment");
  return payment;
}

export async function farmerStatement(actor: Actor, farmerId: string) {
  const farmer = await prisma.farmer.findUnique({ where: { id: farmerId } });
  if (!farmer) throw notFound("Farmer");
  const allowed =
    actor.role === "SUPER_ADMIN" ||
    (actor.role === "FARMER" && actor.farmerId === farmerId) ||
    (can(actor, "payment.read") && !!actor.orgId && farmer.cooperativeId === actor.orgId);
  if (!allowed) throw forbidden();
  const code = accountCodes.farmerWallet(farmer.agrilinkId);
  const [entries, payments, balance] = await Promise.all([
    prisma.ledgerEntry.findMany({
      where: { account: { code } },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.payment.findMany({
      where: { farmerId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        splits: { orderBy: { order: "asc" } },
        purchase: {
          select: {
            ref: true,
            quantity: true,
            unit: true,
            crop: { select: { name: true } },
            buyerOrg: { select: { name: true } },
          },
        },
      },
    }),
    balanceOf(prisma, code),
  ]);
  return { farmer, entries, payments, totalReceivedLe: balance.toFixed(2) };
}

// ---------------------------------------------------------------------------
// Reconciliation (provider statement CSV until a statement API exists)
// ---------------------------------------------------------------------------

export interface StatementRow {
  providerRef: string;
  amountLe: string;
  status: string;
}

export async function reconcile(
  actor: Actor,
  provider: ProviderCode,
  rows: StatementRow[],
  periodFrom: Date,
  periodTo: Date,
) {
  if (!can(actor, "payment.admin")) throw forbidden();
  const ours = await prisma.providerInstruction.findMany({
    where: { provider, status: "SUCCESS", updatedAt: { gte: periodFrom, lte: periodTo } },
    include: { split: { include: { payment: { select: { ref: true } } } } },
  });
  const byRef = new Map(ours.filter((o) => o.providerRef).map((o) => [o.providerRef!, o]));
  const seen = new Set<string>();
  const matched: string[] = [];
  const mismatched: { providerRef: string; ours: string; theirs: string; reason: string }[] = [];
  const unknown: StatementRow[] = [];
  for (const r of rows) {
    const o = byRef.get(r.providerRef);
    if (!o) {
      unknown.push(r);
      continue;
    }
    seen.add(r.providerRef);
    const amountOk = new Prisma.Decimal(r.amountLe || 0).equals(o.amountLe);
    const statusOk = /^(success|successful|completed|ok)$/i.test(r.status.trim());
    if (amountOk && statusOk) matched.push(r.providerRef);
    else
      mismatched.push({
        providerRef: r.providerRef,
        ours: o.amountLe.toFixed(2),
        theirs: r.amountLe,
        reason: !amountOk ? "AMOUNT" : "STATUS",
      });
  }
  const missing = ours
    .filter((o) => o.providerRef && !seen.has(o.providerRef))
    .map((o) => ({
      providerRef: o.providerRef!,
      payment: o.split.payment.ref,
      amountLe: o.amountLe.toFixed(2),
    }));
  const report = { matched, mismatched, missing, unknown };
  const run = await prisma.$transaction(async (tx) => {
    const created = await tx.reconciliationRun.create({
      data: {
        provider,
        periodFrom,
        periodTo,
        matched: matched.length,
        mismatched: mismatched.length + unknown.length,
        missing: missing.length,
        report: report as unknown as Prisma.InputJsonValue,
        createdById: actor.userId,
      },
    });
    await audit(tx, {
      actor,
      action: "payment.reconciled",
      entity: "ReconciliationRun",
      entityId: created.id,
      after: {
        matched: matched.length,
        mismatched: mismatched.length,
        missing: missing.length,
        unknown: unknown.length,
      },
    });
    return created;
  });
  return { run, report };
}

// ---------------------------------------------------------------------------
// TenkiPay (module 04 §6, §10–§13)
// ---------------------------------------------------------------------------

/** Actor recorded for automatic actions (provider webhooks, scheduled jobs). */
const SYSTEM_ACTOR = { userId: "system", role: "SUPER_ADMIN", orgId: null } as unknown as Actor;

/**
 * TenkiPay reversed a transfer that had completed: post the opposite journal and mark the split failed
 * so the payment shows PARTIAL and the co-op and admins see it. Savings/loan effects of the original
 * split are flagged for review rather than undone automatically.
 */
async function reverseInstruction(
  tx: Tx,
  inst: {
    id: string;
    splitId: string;
    amountLe: Prisma.Decimal;
    providerRef: string | null;
    split: {
      type: SplitType;
      targetId: string;
      paymentId: string;
      payment: { payerOrgId: string | null; ref: string; sourceAccountCode: string | null };
    };
  },
  result: ProviderResult,
) {
  const lines = await journalFor(
    tx,
    inst.split.payment,
    inst.split,
    inst.amountLe.toFixed(2),
    inst.providerRef ?? result.providerRef,
  );
  await postJournal(
    tx,
    lines.map((l) => ({
      ...l,
      debitLe: l.creditLe,
      creditLe: l.debitLe,
      memo: `REVERSAL ${l.memo ?? ""}`.trim(),
    })),
    inst.split.paymentId,
  );
  await tx.providerInstruction.update({
    where: { id: inst.id },
    data: {
      status: "REVERSED",
      retryable: false,
      providerStatus: result.providerStatus ?? "REVERSED",
      lastError:
        "REVERSED: the provider reversed this transfer — check related savings or loan records.",
      responsePayload: (result.raw ?? result) as Prisma.InputJsonValue,
    },
  });
  await tx.paymentSplit.update({ where: { id: inst.splitId }, data: { status: "FAILED" } });
  await audit(tx, {
    actor: SYSTEM_ACTOR,
    action: "payment.reversed",
    entity: "ProviderInstruction",
    entityId: inst.id,
    after: {
      payment: inst.split.payment.ref,
      splitType: inst.split.type,
      amountLe: inst.amountLe.toFixed(2),
    },
  });
}

/**
 * TenkiPay webhook for one organisation's account: store raw → verify with that account's secret →
 * drop repeated deliveries → apply. Returns quickly; TenkiPay retries on non-2xx.
 */
export async function handleTenkiPayWebhook(
  accountId: string,
  headers: Record<string, string>,
  rawBody: string,
) {
  const deliveryId = headers["x-tenkipay-delivery"] || null;
  if (deliveryId) {
    const seen = await prisma.providerCallback.findUnique({ where: { deliveryId } });
    if (seen?.processedAt) return { ok: true, duplicate: true };
  }
  const account = await prisma.orgPaymentAccount.findUnique({ where: { id: accountId } });
  let signatureOk = false;
  let adapter: Awaited<ReturnType<typeof adapterForInstruction>> | null = null;
  if (account) {
    adapter = await adapterForInstruction({
      provider: "TENKIPAY",
      payerAccountId: account.id,
    }).catch(() => null);
    signatureOk = adapter?.verifyCallback(headers, rawBody) ?? false;
  }
  const event = headers["x-tenkipay-event"] || null;
  const cb = deliveryId
    ? await prisma.providerCallback.upsert({
        where: { deliveryId },
        create: {
          provider: "TENKIPAY",
          deliveryId,
          event,
          accountId,
          headers,
          body: rawBody,
          signatureOk,
        },
        update: { signatureOk, body: rawBody },
      })
    : await prisma.providerCallback.create({
        data: { provider: "TENKIPAY", event, accountId, headers, body: rawBody, signatureOk },
      });
  if (!account || !signatureOk || !adapter) {
    await prisma.providerCallback.update({
      where: { id: cb.id },
      data: { error: account ? "Invalid signature" : "Unknown account" },
    });
    throw new AppError("UNAUTHENTICATED", "Invalid signature");
  }
  const parsed = adapter.parseCallback(rawBody, headers);
  if (parsed?.event?.startsWith("checkout.")) {
    const { applyCollectionResult } = await import("./collections");
    const ok = await applyCollectionResult(parsed);
    await prisma.providerCallback.update({
      where: { id: cb.id },
      data: { processedAt: new Date(), error: ok ? null : "Unknown checkout session" },
    });
    return { ok };
  }
  const inst = parsed
    ? await prisma.providerInstruction.findFirst({
        where: {
          payerAccountId: account.id,
          OR: [
            ...(parsed.providerRef ? [{ providerRef: parsed.providerRef }] : []),
            ...(parsed.idempotencyKey ? [{ idempotencyKey: parsed.idempotencyKey }] : []),
          ],
        },
        select: { id: true, split: { select: { paymentId: true } } },
      })
    : null;
  if (!parsed || !inst) {
    await prisma.providerCallback.update({
      where: { id: cb.id },
      data: { error: parsed ? "Unknown transfer" : "Unparseable body", processedAt: new Date() },
    });
    return { ok: false };
  }
  await applyResult(inst.id, parsed);
  await maybeCompletePayment(inst.split.paymentId);
  await prisma.providerCallback.update({ where: { id: cb.id }, data: { processedAt: new Date() } });
  return { ok: true };
}

/**
 * Before a manager approves a batch: TenkiPay fees per split and the payer's balance.
 * Fees are added to the payer's debit, never taken from the farmer.
 */
export async function quoteBatch(actor: Actor, batchId: string) {
  if (!can(actor, "payment.approve")) throw forbidden();
  const batch = await prisma.purchaseBatch.findUnique({
    where: { id: batchId },
    include: {
      purchases: {
        where: { status: { in: ["RECORDED", "APPROVED"] } },
        include: { farmer: { include: { wallets: { where: { isPrimary: true }, take: 1 } } } },
      },
    },
  });
  if (!batch || (actor.role !== "SUPER_ADMIN" && batch.ownerOrgId !== actor.orgId))
    throw notFound("Batch");
  const totalLe = batch.purchases.reduce((t, p) => t.plus(p.netLe), new Prisma.Decimal(0));
  if (paymentMode() !== "tenkipay")
    return {
      mode: "mock" as const,
      environment: "MOCK" as const,
      totalLe: totalLe.toFixed(2),
      feesLe: "0.00",
      balanceLe: null,
      connected: true,
      enough: true,
    };
  const account = await activeAccountFor(prisma, batch.ownerOrgId);
  if (!account)
    return {
      mode: "tenkipay" as const,
      environment: currentEnvironment(),
      totalLe: totalLe.toFixed(2),
      feesLe: null,
      balanceLe: null,
      connected: false,
      enough: false,
    };
  const adapter = await adapterForInstruction({ provider: "TENKIPAY", payerAccountId: account.id });
  let fees = new Prisma.Decimal(0);
  let quoteError: string | null = null;
  for (const p of batch.purchases) {
    const wallet = p.farmer.wallets[0];
    if (!wallet || !adapter.quote) continue;
    try {
      const q = await adapter.quote({
        from: account.walletNumber ?? "",
        to: wallet.msisdn,
        network: wallet.provider,
        amountLe: p.netLe.toFixed(2),
        narration: `SaloneFarm ${p.ref}`,
      });
      fees = fees.plus(q.feeLe);
    } catch (e) {
      quoteError = (e as Error).message;
      break;
    }
  }
  let balance: string | null = null;
  try {
    balance = (await adapter.balance?.()) ?? null;
  } catch {
    balance = null;
  }
  const needed = totalLe.plus(fees);
  return {
    mode: "tenkipay" as const,
    environment: account.environment,
    totalLe: totalLe.toFixed(2),
    feesLe: quoteError ? null : fees.toFixed(2),
    balanceLe: balance,
    connected: true,
    // Sandbox reports no balance; only a known, too-small live balance blocks approval.
    enough: balance === null || new Prisma.Decimal(balance).gte(needed),
    quoteError,
  };
}

/** Daily: re-query recent TenkiPay transfers per account and record what doesn't match (§13). */
export async function reconcileTenkiPayAccounts(hours = 48) {
  if (paymentMode() !== "tenkipay") return { accounts: 0 };
  const since = new Date(Date.now() - hours * 3_600_000);
  const accounts = await prisma.orgPaymentAccount.findMany({
    where: { active: true, provider: "TENKIPAY", environment: currentEnvironment() },
  });
  for (const account of accounts) {
    const insts = await prisma.providerInstruction.findMany({
      where: {
        payerAccountId: account.id,
        providerRef: { not: null },
        status: { in: ["SUCCESS", "FAILED", "REVERSED"] },
        updatedAt: { gte: since },
      },
      take: 500,
    });
    const adapter = await adapterForInstruction({
      provider: "TENKIPAY",
      payerAccountId: account.id,
    });
    const matched: string[] = [];
    const mismatched: { providerRef: string; ours: string; theirs: string }[] = [];
    const missing: string[] = [];
    for (const i of insts) {
      const r = await adapter
        .getStatus({ providerRef: i.providerRef, idempotencyKey: i.idempotencyKey })
        .catch(() => null);
      if (!r) missing.push(i.providerRef!);
      else if (r.status === i.status) matched.push(i.providerRef!);
      else mismatched.push({ providerRef: i.providerRef!, ours: i.status, theirs: r.status });
    }
    await prisma.reconciliationRun.create({
      data: {
        provider: "TENKIPAY",
        accountId: account.id,
        periodFrom: since,
        periodTo: new Date(),
        matched: matched.length,
        mismatched: mismatched.length,
        missing: missing.length,
        report: { matched, mismatched, missing } as Prisma.InputJsonValue,
        createdById: "system",
      },
    });
  }
  return { accounts: accounts.length };
}
