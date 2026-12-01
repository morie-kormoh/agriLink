import { signRequest, toIdempotencyKey } from "./signing";

export interface TenkiPayCredentials {
  publicKey: string;
  secretKey: string;
  baseUrl?: string;
}

export type TenkiPayResponse =
  | { ok: true; status: number; body: unknown }
  | { ok: false; status: number; body: unknown; error: string; code: string; retryable: boolean };

const API = "/api/v1/merchant";

/**
 * Signed HTTP calls to TenkiPay. The body is serialised once and the same string is signed and sent.
 * Never throws for HTTP or network errors: callers get a result they can map to a provider status.
 */
export class TenkiPayClient {
  constructor(
    private readonly creds: TenkiPayCredentials,
    private readonly opts: { timeoutMs?: number; fetch?: typeof fetch; now?: () => Date } = {},
  ) {}

  get(path: string) {
    return this.request("GET", path);
  }

  post(path: string, body: unknown, idempotencyKey?: string) {
    return this.request("POST", path, JSON.stringify(body), idempotencyKey);
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    rawBody = "",
    idempotencyKey?: string,
  ): Promise<TenkiPayResponse> {
    const fullPath = `${API}${path}`;
    const timestamp = (this.opts.now?.() ?? new Date()).toISOString();
    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-TenkiPay-Key": this.creds.publicKey,
      "X-TenkiPay-Timestamp": timestamp,
      "X-TenkiPay-Signature": signRequest(
        this.creds.secretKey,
        timestamp,
        method,
        fullPath,
        rawBody,
      ),
    };
    if (method === "POST") headers["Content-Type"] = "application/json";
    if (idempotencyKey) headers["Idempotency-Key"] = toIdempotencyKey(idempotencyKey);
    const base = (this.creds.baseUrl ?? "https://me.tenkipay.com").replace(/\/$/, "");
    const doFetch = this.opts.fetch ?? fetch;
    let res: Response;
    try {
      res = await doFetch(`${base}${fullPath}`, {
        method,
        headers,
        body: method === "POST" ? rawBody : undefined,
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 15_000),
      });
    } catch (e) {
      const timeout = (e as Error).name === "TimeoutError" || (e as Error).name === "AbortError";
      return {
        ok: false,
        status: 0,
        body: null,
        code: timeout ? "TIMEOUT" : "NETWORK_ERROR",
        error: timeout ? "TenkiPay did not answer in time" : (e as Error).message,
        retryable: true,
      };
    }
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (res.ok) return { ok: true, status: res.status, body };
    const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
    const err = (b.error && typeof b.error === "object" ? b.error : b) as Record<string, unknown>;
    const message =
      (typeof err.message === "string" && err.message) ||
      (typeof b.error === "string" && b.error) ||
      `HTTP ${res.status}`;
    const code =
      (typeof err.code === "string" && err.code) ||
      (res.status === 409
        ? "IDEMPOTENCY_CONFLICT"
        : res.status === 401 || res.status === 403
          ? "AUTH_FAILED"
          : res.status === 429
            ? "RATE_LIMITED"
            : res.status >= 500
              ? "PROVIDER_ERROR"
              : "REQUEST_REJECTED");
    const retryable = res.status === 409 || res.status === 429 || res.status >= 500;
    return { ok: false, status: res.status, body, error: message, code, retryable };
  }
}
