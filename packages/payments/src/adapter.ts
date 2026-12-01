/**
 * Provider adapter interface (module 04). Mobile money goes through one aggregator, TenkiPay
 * (Orange Money, Africell Money, QMoney and TenkiPay wallets); MOCK is for demos and tests and
 * INTERNAL is for movements that need no transfer (ledger only).
 * Adapters must be idempotent on `idempotencyKey` (same key → same transfer, never a second one).
 */
export type ProviderCode =
  "MOCK" | "TENKIPAY" | "INTERNAL" | "ORANGE_MONEY" | "AFRIMONEY" | "QMONEY" | "SAPS" | "BANK";

/** Destination wallet network. AFRIMONEY is Africell Money. */
export type WalletNetwork = "ORANGE_MONEY" | "AFRIMONEY" | "QMONEY" | "TENKIPAY";

export type ProviderStatus = "PENDING" | "SUCCESS" | "FAILED" | "REVERSED";

export interface ProviderResult {
  status: ProviderStatus;
  providerRef?: string;
  /** Machine-readable failure code, e.g. INSUFFICIENT_FUNDS, ACCOUNT_NOT_FOUND, TIMEOUT */
  errorCode?: string;
  error?: string;
  /** Whether trying again later may succeed */
  retryable?: boolean;
  /** Provider's own status word, e.g. COMPLETED, READY_FOR_PICKUP */
  providerStatus?: string;
  /** Fee charged by the provider, when it reports one */
  feeLe?: string;
  raw?: unknown;
}

export interface DisburseRequest {
  idempotencyKey: string;
  from: string;
  to: string;
  amountLe: string;
  narration: string;
  /** Destination network; required by TenkiPay, ignored by the mock */
  network?: WalletNetwork | null;
}

export interface QuoteResult {
  feeLe: string;
  totalDebitLe: string;
  raw?: unknown;
}

export interface CheckoutRequest {
  idempotencyKey: string;
  reference: string;
  amountLe: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutResult {
  sessionId: string;
  checkoutUrl: string;
  status: ProviderStatus;
  providerStatus?: string;
  raw?: unknown;
}

export interface PaymentAdapter {
  readonly code: ProviderCode;
  lookupAccountName(msisdn: string): Promise<{ name: string } | null>;
  disburse(req: DisburseRequest): Promise<ProviderResult>;
  /** Look up a transfer by provider ref or our idempotency key. Must be called before any re-send. */
  getStatus(ref: {
    providerRef?: string | null;
    idempotencyKey: string;
  }): Promise<ProviderResult | null>;
  verifyCallback(headers: Record<string, string>, rawBody: string): boolean;
  parseCallback(
    rawBody: string,
    headers?: Record<string, string>,
  ): (ProviderResult & { idempotencyKey?: string; event?: string; sessionId?: string }) | null;
  /** Fee and total debit before sending (TenkiPay /transfers/quote) */
  quote?(req: Omit<DisburseRequest, "idempotencyKey">): Promise<QuoteResult>;
  /** Payer's available balance; null when the provider doesn't report one (sandbox) */
  balance?(): Promise<string | null>;
  /** Hosted pay-in page (TenkiPay Checkout) */
  createCheckout?(req: CheckoutRequest): Promise<CheckoutResult>;
  getCheckout?(sessionId: string): Promise<CheckoutResult>;
}

export class ProviderNotConfiguredError extends Error {
  constructor(code: ProviderCode) {
    super(
      `Payment provider ${code} is not configured (connect a TenkiPay account, or use PAYMENT_PROVIDER_MODE=mock).`,
    );
    this.name = "ProviderNotConfiguredError";
  }
}
