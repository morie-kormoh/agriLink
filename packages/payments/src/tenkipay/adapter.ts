import type {
  CheckoutRequest,
  CheckoutResult,
  DisburseRequest,
  PaymentAdapter,
  ProviderResult,
  QuoteResult,
} from "../adapter";
import { TenkiPayClient, type TenkiPayCredentials, type TenkiPayResponse } from "./client";
import { verifyWebhook } from "./signing";
import {
  checkoutBody,
  parseBalance,
  parseCheckout,
  parseQuote,
  parseTransfer,
  parseWebhook,
  transferBody,
} from "./wire";

/**
 * One adapter for every mobile money network TenkiPay reaches (Orange Money, Africell Money, QMoney)
 * and for TenkiPay wallets. An instance acts for one organisation's TenkiPay account.
 */
export class TenkiPayAdapter implements PaymentAdapter {
  readonly code = "TENKIPAY" as const;
  private readonly client: TenkiPayClient;

  constructor(
    creds: TenkiPayCredentials & { webhookSecret?: string | null },
    opts: ConstructorParameters<typeof TenkiPayClient>[1] = {},
  ) {
    this.client = new TenkiPayClient(creds, opts);
    this.webhookSecret = creds.webhookSecret ?? null;
  }
  private readonly webhookSecret: string | null;

  /** TenkiPay doesn't publish a name-lookup endpoint yet (module 04 §8). */
  async lookupAccountName() {
    return null;
  }

  async quote(req: Omit<DisburseRequest, "idempotencyKey">): Promise<QuoteResult> {
    const res = await this.client.post(
      "/transfers/quote",
      this.body({ ...req, idempotencyKey: "quote" }),
    );
    if (!res.ok) throw new Error(`TenkiPay quote failed: ${res.error}`);
    return parseQuote(res.body);
  }

  async disburse(req: DisburseRequest): Promise<ProviderResult> {
    if (!req.network) {
      return {
        status: "FAILED",
        errorCode: "NO_NETWORK",
        error: "Destination network missing",
        retryable: false,
      };
    }
    const res = await this.client.post("/transfers", this.body(req), req.idempotencyKey);
    return this.result(res);
  }

  /**
   * Status by TenkiPay transfer id. Without an id (the first send timed out) we return null, and the
   * orchestrator re-sends with the same Idempotency-Key and the same body, which TenkiPay answers with
   * the stored result instead of making a second transfer.
   */
  async getStatus(ref: { providerRef?: string | null; idempotencyKey: string }) {
    if (!ref.providerRef) return null;
    const res = await this.client.get(`/transfers/${encodeURIComponent(ref.providerRef)}`);
    if (!res.ok && res.status === 404) return null;
    return this.result(res);
  }

  async balance(): Promise<string | null> {
    const res = await this.client.get("/balance");
    if (!res.ok) throw new Error(`TenkiPay balance failed: ${res.error}`);
    return parseBalance(res.body);
  }

  async createCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
    const res = await this.client.post(
      "/checkout/sessions",
      checkoutBody({
        reference: req.reference,
        amountLe: req.amountLe,
        successUrl: req.successUrl,
        cancelUrl: req.cancelUrl,
      }),
      req.idempotencyKey,
    );
    if (!res.ok) throw new Error(`TenkiPay checkout failed: ${res.error}`);
    return parseCheckout(res.body);
  }

  async getCheckout(sessionId: string): Promise<CheckoutResult> {
    const res = await this.client.get(`/checkout/sessions/${encodeURIComponent(sessionId)}`);
    if (!res.ok) throw new Error(`TenkiPay checkout status failed: ${res.error}`);
    return parseCheckout(res.body);
  }

  verifyCallback(headers: Record<string, string>, rawBody: string) {
    if (!this.webhookSecret) return false;
    return verifyWebhook(this.webhookSecret, headers, rawBody).ok;
  }

  parseCallback(rawBody: string, headers: Record<string, string> = {}) {
    const w = parseWebhook(rawBody, headers["x-tenkipay-event"]);
    if (!w || w.kind === "other") return null;
    if (w.kind === "checkout") {
      return {
        status: w.status,
        providerRef: w.sessionId,
        providerStatus: w.providerStatus,
        sessionId: w.sessionId,
        idempotencyKey: w.idempotencyKey,
        event: w.event,
        raw: w.raw,
      };
    }
    return { ...w, event: w.event };
  }

  private body(req: DisburseRequest) {
    return transferBody({
      reference: req.idempotencyKey,
      amountLe: req.amountLe,
      network: req.network!,
      to: req.to,
      narration: req.narration,
    });
  }

  private result(res: TenkiPayResponse): ProviderResult {
    if (res.ok) return parseTransfer(res.body);
    // 409: same key still processing (or a changed body) — never re-send, poll instead.
    if (res.code === "IDEMPOTENCY_CONFLICT")
      return { status: "PENDING", providerStatus: "CONFLICT", raw: res.body };
    return {
      status: "FAILED",
      errorCode: res.code,
      error: res.error,
      retryable: res.retryable,
      raw: res.body,
    };
  }
}
