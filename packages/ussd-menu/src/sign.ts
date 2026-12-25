import { createHmac, timingSafeEqual } from "node:crypto";

/** Signature on calls from apps/ussd to the web app, on top of the bearer token. */
export const SIGNATURE_HEADER = "x-agrilink-signature";
export const TIMESTAMP_HEADER = "x-agrilink-timestamp";
const MAX_AGE_MS = 5 * 60_000;

export function signRequest(secret: string, timestamp: string, path: string, body: string) {
  return createHmac("sha256", secret).update(`${timestamp}.${path}.${body}`).digest("hex");
}

export function verifySignature(
  secret: string,
  input: { timestamp: string | null; signature: string | null; path: string; body: string },
  now = Date.now(),
): boolean {
  if (!input.timestamp || !input.signature) return false;
  const age = Math.abs(now - Number(input.timestamp));
  if (!Number.isFinite(age) || age > MAX_AGE_MS) return false;
  const expected = Buffer.from(signRequest(secret, input.timestamp, input.path, input.body));
  const given = Buffer.from(input.signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
