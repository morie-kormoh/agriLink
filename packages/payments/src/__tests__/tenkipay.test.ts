import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, maskKey } from "../crypto";
import { InternalAdapter } from "../internal";
import {
  TenkiPayAdapter,
  checkKeys,
  destinationNumber,
  mapCheckoutStatus,
  mapTransferStatus,
  parseWebhook,
  signRequest,
  signWebhook,
  stringToSign,
  toIdempotencyKey,
  verifyWebhook,
} from "../tenkipay";

const SK = "sk_test_secret123";
const PK = "pk_test_public123";

describe("TenkiPay request signing", () => {
  it("signs timestamp, method, path and the exact body", () => {
    const ts = "2026-11-23T10:00:00.000Z";
    const body = '{"amount":"250.00","currency":"SLE"}';
    const expected = createHmac("sha256", SK)
      .update(`${ts}\nPOST\n/api/v1/merchant/transfers\n${body}`)
      .digest("hex");
    expect(signRequest(SK, ts, "post", "/api/v1/merchant/transfers", body)).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
  });

  it("uses an empty last line for GET and drops the query string", () => {
    expect(stringToSign("T", "get", "/api/v1/merchant/balance?x=1", "")).toBe(
      "T\nGET\n/api/v1/merchant/balance\n",
    );
  });

  it("keeps idempotency keys inside TenkiPay's rules", () => {
    expect(toIdempotencyKey("purchase:abc:split:1")).toBe("purchase:abc:split:1");
    expect(toIdempotencyKey("a b/c")).toBe("a-b-c000");
    expect(toIdempotencyKey("x".repeat(300))).toHaveLength(191);
  });
});

describe("TenkiPay webhooks", () => {
  const secret = "whsec_test";
  const body = '{"event":"transfer.completed","data":{"id":"tr_1","status":"COMPLETED"}}';
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);

  it("accepts a fresh, correctly signed delivery", () => {
    const sig = signWebhook(secret, ts, body);
    expect(sig.startsWith("v1=")).toBe(true);
    expect(
      verifyWebhook(secret, { "x-tenkipay-timestamp": ts, "x-tenkipay-signature": sig }, body, now),
    ).toEqual({ ok: true });
  });

  it("rejects tampered bodies, wrong secrets and stale timestamps", () => {
    const sig = signWebhook(secret, ts, body);
    const h = { "x-tenkipay-timestamp": ts, "x-tenkipay-signature": sig };
    expect(verifyWebhook(secret, h, body.replace("tr_1", "tr_2"), now).ok).toBe(false);
    expect(verifyWebhook("whsec_other", h, body, now).ok).toBe(false);
    expect(verifyWebhook(secret, h, body, now + 301_000)).toEqual({ ok: false, reason: "STALE" });
    expect(verifyWebhook(secret, {}, body, now)).toEqual({ ok: false, reason: "MISSING_HEADERS" });
  });

  it("parses transfer and checkout events", () => {
    expect(parseWebhook(body)).toMatchObject({
      kind: "transfer",
      status: "SUCCESS",
      providerRef: "tr_1",
    });
    const reversed = parseWebhook('{"data":{"id":"tr_1"}}', "transfer.reversed");
    expect(reversed).toMatchObject({ status: "REVERSED", providerStatus: "REVERSED" });
    const checkout = parseWebhook(
      '{"event":"checkout.payment_completed","data":{"session_id":"CS-1","merchant_reference":"col:1"}}',
    );
    expect(checkout).toMatchObject({
      kind: "checkout",
      status: "SUCCESS",
      sessionId: "CS-1",
      idempotencyKey: "col:1",
    });
    expect(parseWebhook("not json")).toBeNull();
  });
});

describe("TenkiPay mapping", () => {
  it("maps transfer and checkout statuses", () => {
    expect(mapTransferStatus("QUEUED")).toBe("PENDING");
    expect(mapTransferStatus("READY_FOR_PICKUP")).toBe("PENDING");
    expect(mapTransferStatus("COMPLETED")).toBe("SUCCESS");
    expect(mapTransferStatus("REVERSED")).toBe("REVERSED");
    expect(mapCheckoutStatus("ACSC")).toBe("SUCCESS");
    expect(mapCheckoutStatus("EXPIRED")).toBe("FAILED");
    expect(mapCheckoutStatus("AUTH_PENDING")).toBe("PENDING");
  });

  it("sends Sierra Leone numbers in local form and wallet numbers as they are", () => {
    expect(destinationNumber("ORANGE_MONEY", "+23276123456")).toBe("076123456");
    expect(destinationNumber("QMONEY", "031123456")).toBe("031123456");
    expect(destinationNumber("TENKIPAY", " TP-0001 ")).toBe("TP-0001");
  });
});

describe("TenkiPay keys", () => {
  const prod = { production: true, demo: false };
  const dev = { production: false, demo: false };
  it("accepts matching pairs", () => {
    expect(checkKeys(PK, SK, dev)).toEqual({ ok: true, environment: "SANDBOX" });
    expect(checkKeys("pk_live_a", "sk_live_b", prod)).toEqual({ ok: true, environment: "LIVE" });
  });
  it("refuses live keys outside production and test keys in production", () => {
    expect(checkKeys("pk_live_a", "sk_live_b", dev).ok).toBe(false);
    expect(checkKeys(PK, SK, prod).ok).toBe(false);
    expect(checkKeys(PK, SK, { production: true, demo: true }).ok).toBe(true);
    expect(checkKeys(PK, "sk_live_b", prod).ok).toBe(false);
    expect(checkKeys("sk_test_a", SK, dev).ok).toBe(false);
  });
});

describe("TenkiPay adapter (stubbed HTTP)", () => {
  function stub(responses: { status: number; body: unknown }[]) {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchStub = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const r = responses.shift() ?? { status: 500, body: {} };
      return new Response(JSON.stringify(r.body), { status: r.status });
    }) as unknown as typeof fetch;
    return { calls, fetchStub };
  }
  const req = {
    idempotencyKey: "purchase:p1:split:1",
    from: "TP-COOP",
    to: "+23276123456",
    amountLe: "3320",
    narration: "SaloneFarm PUR-1 Rice",
    network: "ORANGE_MONEY" as const,
  };

  it("signs and sends a transfer with the instruction's idempotency key", async () => {
    const { calls, fetchStub } = stub([
      { status: 201, body: { data: { id: "tr_9", status: "QUEUED", fee: "5.00" } } },
    ]);
    const a = new TenkiPayAdapter({ publicKey: PK, secretKey: SK }, { fetch: fetchStub });
    const r = await a.disburse(req);
    expect(r).toMatchObject({ status: "PENDING", providerRef: "tr_9", feeLe: "5.00" });
    const { url, init } = calls[0]!;
    expect(url).toBe("https://me.tenkipay.com/api/v1/merchant/transfers");
    const h = init.headers as Record<string, string>;
    expect(h["Idempotency-Key"]).toBe("purchase:p1:split:1");
    expect(h["X-TenkiPay-Key"]).toBe(PK);
    expect(h["X-TenkiPay-Signature"]).toBe(
      signRequest(
        SK,
        h["X-TenkiPay-Timestamp"]!,
        "POST",
        "/api/v1/merchant/transfers",
        String(init.body),
      ),
    );
    expect(JSON.parse(String(init.body))).toMatchObject({
      amount: "3320.00",
      currency: "SLE",
      merchant_reference: "purchase:p1:split:1",
      destination: { type: "ORANGE_MONEY", account: "076123456" },
    });
  });

  it("treats 409 as 'still processing' and classifies failures", async () => {
    const { fetchStub } = stub([
      { status: 409, body: { error: { code: "IDEMPOTENCY_CONFLICT" } } },
      { status: 422, body: { error: { code: "INSUFFICIENT_FUNDS", message: "Top up" } } },
      { status: 503, body: {} },
    ]);
    const a = new TenkiPayAdapter({ publicKey: PK, secretKey: SK }, { fetch: fetchStub });
    expect((await a.disburse(req)).status).toBe("PENDING");
    expect(await a.disburse(req)).toMatchObject({
      status: "FAILED",
      errorCode: "INSUFFICIENT_FUNDS",
      retryable: false,
    });
    expect(await a.disburse(req)).toMatchObject({ status: "FAILED", retryable: true });
  });

  it("returns null status without a transfer id, so the same key is re-sent", async () => {
    const a = new TenkiPayAdapter({ publicKey: PK, secretKey: SK }, { fetch: stub([]).fetchStub });
    expect(await a.getStatus({ idempotencyKey: "k" })).toBeNull();
  });

  it("reports a network timeout as retryable", async () => {
    const failing = (async () => {
      throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
    }) as unknown as typeof fetch;
    const a = new TenkiPayAdapter({ publicKey: PK, secretKey: SK }, { fetch: failing });
    expect(await a.disburse(req)).toMatchObject({
      status: "FAILED",
      errorCode: "TIMEOUT",
      retryable: true,
    });
  });
});

describe("payment secrets and internal adapter", () => {
  it("encrypts and decrypts secrets; a wrong key fails", () => {
    const enc = encryptSecret("sk_live_supersecret", "a-long-encryption-key");
    expect(enc).not.toContain("supersecret");
    expect(decryptSecret(enc, "a-long-encryption-key")).toBe("sk_live_supersecret");
    expect(() => decryptSecret(enc, "another-long-key-xyz")).toThrow();
    expect(maskKey("sk_test_1234567890abcd")).toBe("sk_test_12…abcd");
  });

  it("internal adapter succeeds without moving money", async () => {
    const r = await new InternalAdapter().disburse({
      idempotencyKey: "k1",
      from: "a",
      to: "a",
      amountLe: "80",
      narration: "dues",
    });
    expect(r).toMatchObject({ status: "SUCCESS", providerStatus: "RETAINED" });
  });
});
