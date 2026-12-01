import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * TenkiPay request signing and webhook verification (https://me.tenkipay.com/developers/docs).
 *
 * Requests:  X-TenkiPay-Signature = hex(HMAC-SHA256(secretKey, `${timestamp}\n${METHOD}\n${path}\n${rawBody}`))
 *            path = request path only (leading slash, no host, no query); rawBody = exact bytes sent ("" for GET).
 * Webhooks:  X-TenkiPay-Signature = "v1=" + hex(HMAC-SHA256(webhookSecret, `${unixTimestamp}.${rawBody}`)),
 *            rejected when the timestamp is more than 300 s from now.
 */
export function stringToSign(timestamp: string, method: string, path: string, rawBody: string) {
  const pathOnly = path.split("?")[0] ?? path;
  return `${timestamp}\n${method.toUpperCase()}\n${pathOnly}\n${rawBody}`;
}

export function signRequest(
  secretKey: string,
  timestamp: string,
  method: string,
  path: string,
  rawBody: string,
): string {
  return createHmac("sha256", secretKey)
    .update(stringToSign(timestamp, method, path, rawBody), "utf8")
    .digest("hex");
}

export const WEBHOOK_TOLERANCE_SECONDS = 300;

export function signWebhook(webhookSecret: string, unixTimestamp: string, rawBody: string): string {
  return `v1=${createHmac("sha256", webhookSecret).update(`${unixTimestamp}.${rawBody}`, "utf8").digest("hex")}`;
}

function safeEqualHex(a: string, b: string) {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Verify before parsing; constant-time compare; stale or future timestamps are rejected. */
export function verifyWebhook(
  webhookSecret: string,
  headers: Record<string, string | undefined>,
  rawBody: string,
  nowMs = Date.now(),
): { ok: true } | { ok: false; reason: string } {
  const h = (k: string) => headers[k] ?? headers[k.toLowerCase()];
  const ts = h("x-tenkipay-timestamp");
  const sig = h("x-tenkipay-signature");
  if (!ts || !sig) return { ok: false, reason: "MISSING_HEADERS" };
  const seconds = Number(ts);
  if (!Number.isFinite(seconds)) return { ok: false, reason: "BAD_TIMESTAMP" };
  if (Math.abs(nowMs / 1000 - seconds) > WEBHOOK_TOLERANCE_SECONDS)
    return { ok: false, reason: "STALE" };
  // A header may carry several signatures ("v1=…, v1=…") while a secret is being rotated.
  const expected = signWebhook(webhookSecret, ts, rawBody);
  const ok = sig.split(",").some((part) => safeEqualHex(part.trim(), expected));
  return ok ? { ok: true } : { ok: false, reason: "BAD_SIGNATURE" };
}

/** Idempotency-Key rule: 8–191 characters from letters, digits, `.`, `_`, `:`, `-`. */
export function toIdempotencyKey(key: string): string {
  const cleaned = key.replace(/[^A-Za-z0-9._:-]/g, "-").slice(0, 191);
  return cleaned.length >= 8 ? cleaned : cleaned.padEnd(8, "0");
}
