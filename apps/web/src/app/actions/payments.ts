"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireActor } from "@/server/auth/actor";
import { type ActionResult, toActionError } from "@/server/errors";
import {
  connectPaymentAccount,
  setPaymentAccountActive,
  testPaymentAccount,
} from "@/server/payments/accounts";
import { createCollection, refreshCollection } from "@/server/payments/collections";
import {
  markInstructionFailed,
  quoteBatch,
  reconcile,
  retryInstruction,
} from "@/server/payments/service";

export async function retryInstructionAction(id: string): Promise<ActionResult> {
  try {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    await retryInstruction(actor, id);
    revalidatePath("/admin/payments");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function markInstructionFailedAction(
  id: string,
  reason: string,
): Promise<ActionResult> {
  try {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    await markInstructionFailed(actor, id, reason);
    revalidatePath("/admin/payments");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

const reconSchema = z.object({
  provider: z.enum(["MOCK", "TENKIPAY", "ORANGE_MONEY", "AFRIMONEY", "QMONEY", "SAPS", "BANK"]),
  from: z.coerce.date(),
  to: z.coerce.date(),
  rows: z
    .array(z.object({ providerRef: z.string().min(1), amountLe: z.string(), status: z.string() }))
    .max(20_000),
});

export async function reconcileAction(input: z.input<typeof reconSchema>) {
  try {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    const d = reconSchema.parse(input);
    const to = new Date(d.to);
    to.setUTCHours(23, 59, 59, 999);
    const r = await reconcile(actor, d.provider, d.rows, d.from, to);
    revalidatePath("/admin/reconciliation");
    return { ok: true as const, data: r.report };
  } catch (e) {
    return toActionError(e);
  }
}

const ACCOUNT_ROLES = ["COOP_ADMIN", "BUYER_ADMIN", "LENDER_ADMIN", "SUPER_ADMIN"] as const;

export async function connectPaymentAccountAction(
  input: Parameters<typeof connectPaymentAccount>[1],
) {
  try {
    const { actor } = await requireActor(ACCOUNT_ROLES);
    const data = await connectPaymentAccount(actor, input);
    revalidatePath("/", "layout");
    return { ok: true as const, data };
  } catch (e) {
    return toActionError(e);
  }
}

export async function testPaymentAccountAction(id: string) {
  try {
    const { actor } = await requireActor(ACCOUNT_ROLES);
    const data = await testPaymentAccount(actor, id);
    revalidatePath("/", "layout");
    return { ok: true as const, data };
  } catch (e) {
    return toActionError(e);
  }
}

export async function setPaymentAccountActiveAction(id: string, active: boolean) {
  try {
    const { actor } = await requireActor(ACCOUNT_ROLES);
    const data = await setPaymentAccountActive(actor, id, active);
    revalidatePath("/", "layout");
    return { ok: true as const, data };
  } catch (e) {
    return toActionError(e);
  }
}

export async function quoteBatchAction(batchId: string) {
  try {
    const { actor } = await requireActor();
    return { ok: true as const, data: await quoteBatch(actor, batchId) };
  } catch (e) {
    return toActionError(e);
  }
}

export async function createCollectionAction(input: Parameters<typeof createCollection>[1]) {
  try {
    const { actor } = await requireActor();
    const c = await createCollection(actor, input);
    revalidatePath("/farmer/loans");
    return { ok: true as const, data: { ref: c.ref, checkoutUrl: c.checkoutUrl } };
  } catch (e) {
    return toActionError(e);
  }
}

export async function refreshCollectionAction(ref: string) {
  try {
    const { actor } = await requireActor();
    const c = await refreshCollection(actor, ref);
    revalidatePath("/farmer/loans");
    return { ok: true as const, data: { status: c.status, applied: !!c.appliedAt } };
  } catch (e) {
    return toActionError(e);
  }
}
