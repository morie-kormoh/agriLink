import type { ProviderResult, ProviderStatus, WalletNetwork } from "../adapter";

/**
 * Everything about TenkiPay's JSON shapes lives here, so a field rename on their side is a one-file change.
 * Request fields follow the documented checkout session style (snake_case, decimal-string amounts, SLE).
 * TODO(go-live): confirm transfer and webhook field names against TenkiPay's Postman collection; the
 * parsers below accept the common aliases so either shape works.
 */
export const CURRENCY = "SLE";

/** SaloneFarm network → TenkiPay destination type. Africell Money is pending confirmation by TenkiPay. */
export const DESTINATION_TYPE: Record<WalletNetwork, string> = {
  ORANGE_MONEY: "ORANGE_MONEY",
  QMONEY: "QMONEY",
  AFRIMONEY: "AFRICELL_MONEY",
  TENKIPAY: "TENKIPAY",
};

/** Sierra Leone numbers go to TenkiPay in local form (0XXXXXXXX); wallet numbers are sent as they are. */
export function destinationNumber(network: WalletNetwork, to: string): string {
  if (network === "TENKIPAY") return to.trim();
  const digits = to.replace(/\D/g, "");
  if (digits.startsWith("232") && digits.length === 11) return `0${digits.slice(3)}`;
  return digits.startsWith("0") ? digits : `0${digits}`;
}

export function transferBody(p: {
  reference: string;
  amountLe: string;
  network: WalletNetwork;
  to: string;
  narration: string;
}) {
  return {
    merchant_reference: p.reference,
    amount: Number(p.amountLe).toFixed(2),
    currency: CURRENCY,
    destination: {
      type: DESTINATION_TYPE[p.network],
      account: destinationNumber(p.network, p.to),
    },
    narration: p.narration.slice(0, 100),
  };
}

export function checkoutBody(p: {
  reference: string;
  amountLe: string;
  successUrl: string;
  cancelUrl: string;
}) {
  return {
    merchant_reference: p.reference,
    amount: Number(p.amountLe).toFixed(2),
    currency: CURRENCY,
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
  };
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const str = (...vals: unknown[]) => {
  for (const v of vals) if (typeof v === "string" && v) return v;
  for (const v of vals) if (typeof v === "number") return String(v);
  return undefined;
};

/** `{ data: {...} }` or the object itself. */
export function unwrap(body: unknown): Json {
  const b = obj(body);
  return b.data && typeof b.data === "object" ? obj(b.data) : b;
}

// --- Status mapping (docs §6.3) -------------------------------------------------------------

const TRANSFER: Record<string, ProviderStatus> = {
  QUEUED: "PENDING",
  PROCESSING: "PENDING",
  READY_FOR_PICKUP: "PENDING",
  COMPLETED: "SUCCESS",
  FAILED: "FAILED",
  REVERSED: "REVERSED",
};
const CHECKOUT: Record<string, ProviderStatus> = {
  AUTH_PENDING: "PENDING",
  ACSC: "SUCCESS",
  RJCT: "FAILED",
  FAILED: "FAILED",
  EXPIRED: "FAILED",
  CANCELLED: "FAILED",
};

export function mapTransferStatus(s: string | undefined): ProviderStatus {
  return (s && TRANSFER[s.toUpperCase()]) || "PENDING";
}
export function mapCheckoutStatus(s: string | undefined): ProviderStatus {
  return (s && CHECKOUT[s.toUpperCase()]) || "PENDING";
}

/** Failure codes we must not retry automatically (they need a person to act). */
const NOT_RETRYABLE =
  /INSUFFICIENT|INVALID|NOT_FOUND|UNSUPPORTED|BLOCKED|LIMIT|DECLINED|REJECT|FORBIDDEN|UNAUTHORI/i;

export function parseTransfer(body: unknown): ProviderResult {
  const d = unwrap(body);
  const providerStatus = str(d.status, d.state)?.toUpperCase();
  const status = mapTransferStatus(providerStatus);
  const errorCode = str(d.failure_code, d.error_code, obj(d.error).code);
  const error = str(d.failure_reason, d.failure_message, d.message, obj(d.error).message);
  return {
    status,
    providerRef: str(d.id, d.uuid, d.transfer_id, d.reference),
    providerStatus,
    feeLe: str(d.fee, d.fee_amount),
    ...(status === "FAILED"
      ? {
          errorCode: errorCode ?? "TRANSFER_FAILED",
          error,
          retryable: !NOT_RETRYABLE.test(`${errorCode} ${error}`),
        }
      : {}),
    raw: body,
  };
}

export function parseQuote(body: unknown) {
  const d = unwrap(body);
  return {
    feeLe: Number(str(d.fee, d.fee_amount, d.charges) ?? 0).toFixed(2),
    totalDebitLe: Number(str(d.total_debit, d.total, d.total_amount, d.amount) ?? 0).toFixed(2),
    raw: body,
  };
}

export function parseCheckout(body: unknown) {
  const d = unwrap(body);
  const providerStatus = str(d.status)?.toUpperCase();
  return {
    sessionId: str(d.session_id, d.id) ?? "",
    checkoutUrl: str(d.checkout_url, d.url) ?? "",
    status: mapCheckoutStatus(providerStatus),
    providerStatus,
    reference: str(d.merchant_reference),
    raw: body,
  };
}

export function parseBalance(body: unknown): string | null {
  const d = unwrap(body);
  const v = str(d.available, d.available_balance, d.balance, d.amount);
  return v === undefined ? null : Number(v).toFixed(2);
}

/** Webhook body → what happened, for transfers and checkouts. */
export function parseWebhook(rawBody: string, eventHeader?: string) {
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const b = obj(body);
  const event = str(eventHeader, b.event, b.type);
  if (!event) return null;
  const d = unwrap(b.data !== undefined ? b : obj(b.payload));
  if (event.startsWith("checkout.")) {
    const c = parseCheckout(d);
    // checkout.payment_completed means ACSC even if the payload omits the status
    const status =
      event === "checkout.payment_completed" && c.status === "PENDING" ? "SUCCESS" : c.status;
    return { kind: "checkout" as const, event, ...c, status, idempotencyKey: c.reference };
  }
  if (event.startsWith("transfer.")) {
    const fromEvent: Record<string, string> = {
      "transfer.completed": "COMPLETED",
      "transfer.failed": "FAILED",
      "transfer.reversed": "REVERSED",
      "transfer.ready_for_pickup": "READY_FOR_PICKUP",
    };
    const t = parseTransfer({ ...d, status: str(d.status) ?? fromEvent[event] });
    return {
      kind: "transfer" as const,
      event,
      ...t,
      idempotencyKey: str(d.merchant_reference, d.idempotency_key),
    };
  }
  return { kind: "other" as const, event };
}
