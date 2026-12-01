import "server-only";
import {
  type MobileMoneyProvider,
  type ProviderCode,
  type ProviderInstruction,
  prisma,
} from "@agrilink/db";
import {
  InternalAdapter,
  MockAdapter,
  type PaymentAdapter,
  ProviderNotConfiguredError,
} from "@agrilink/payments";
import { tenkipayAdapter } from "./accounts";

const globalForAdapters = globalThis as unknown as {
  __agrilinkMock?: MockAdapter;
  __agrilinkInternal?: InternalAdapter;
};

export function mockAdapter(): MockAdapter {
  globalForAdapters.__agrilinkMock ??= new MockAdapter({
    callbackSecret: process.env.PAYMENT_CALLBACK_SECRET ?? "mock-secret",
  });
  return globalForAdapters.__agrilinkMock;
}

function internalAdapter(): InternalAdapter {
  globalForAdapters.__agrilinkInternal ??= new InternalAdapter();
  return globalForAdapters.__agrilinkInternal;
}

/** "mock" = simulated payments; "tenkipay" = real TenkiPay calls (sandbox or live by account keys). */
export function paymentMode(): "mock" | "tenkipay" {
  const m = process.env.PAYMENT_PROVIDER_MODE ?? "mock";
  return m === "tenkipay" || m === "sandbox" || m === "live" ? "tenkipay" : "mock";
}

/**
 * Which rail carries a transfer to this wallet. With TenkiPay every network (Orange Money,
 * Africell Money, QMoney, TenkiPay wallets) goes through the one aggregator; the network is kept on
 * the instruction. In mock mode everything goes through the mock provider.
 */
export function providerForWallet(_network?: MobileMoneyProvider | null): ProviderCode {
  return paymentMode() === "tenkipay" ? "TENKIPAY" : "MOCK";
}

/** Adapter for providers that need no per-organisation credentials. */
export function adapterFor(code: ProviderCode): PaymentAdapter {
  if (code === "MOCK") return mockAdapter();
  if (code === "INTERNAL") return internalAdapter();
  throw new ProviderNotConfiguredError(code);
}

/** Adapter for one instruction: TenkiPay transfers act for the payer's own TenkiPay account. */
export async function adapterForInstruction(
  inst: Pick<ProviderInstruction, "provider" | "payerAccountId">,
): Promise<PaymentAdapter> {
  if (inst.provider !== "TENKIPAY") return adapterFor(inst.provider);
  if (!inst.payerAccountId) throw new ProviderNotConfiguredError("TENKIPAY");
  const account = await prisma.orgPaymentAccount.findUnique({ where: { id: inst.payerAccountId } });
  if (!account || !account.active) throw new ProviderNotConfiguredError("TENKIPAY");
  return tenkipayAdapter(account);
}
