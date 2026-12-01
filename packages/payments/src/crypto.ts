import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Encryption at rest for payment credentials (TenkiPay secret keys, webhook secrets).
 * AES-256-GCM; the stored form is `v1:<iv>:<tag>:<ciphertext>` (base64url parts).
 * The key comes from PAYMENTS_ENCRYPTION_KEY (any long random string; it is hashed to 32 bytes).
 */
function keyFrom(secret: string): Buffer {
  if (!secret || secret.length < 16) {
    throw new Error("PAYMENTS_ENCRYPTION_KEY must be set (at least 16 characters).");
  }
  return createHash("sha256").update(secret, "utf8").digest();
}

export function encryptSecret(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv, tag, data]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(":");
}

export function decryptSecret(stored: string, secret: string): string {
  const [v, iv, tag, data] = stored.split(":");
  if (v !== "v1" || !iv || !tag || data === undefined) throw new Error("Unknown secret format.");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

/** Show only the start and end of a key, e.g. sk_test_ab…9f */
export function maskKey(key: string): string {
  if (key.length <= 12) return `${key.slice(0, 4)}…`;
  return `${key.slice(0, 10)}…${key.slice(-4)}`;
}
