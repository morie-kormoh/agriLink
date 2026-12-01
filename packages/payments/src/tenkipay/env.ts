/** TenkiPay chooses sandbox or live by the key prefix; the base URL is the same for both. */
export type TenkiPayEnvironment = "SANDBOX" | "LIVE";

export const DEFAULT_BASE_URL = "https://me.tenkipay.com";

export function environmentOfKey(key: string): TenkiPayEnvironment | null {
  if (/^(pk|sk)_live_/.test(key)) return "LIVE";
  if (/^(pk|sk)_test_/.test(key)) return "SANDBOX";
  return null;
}

/**
 * Keys must be a matching pair (test with test, live with live). Live keys are refused outside
 * production, so a developer can never move real money by mistake; sandbox keys in production are
 * allowed only for the public demo.
 */
export function checkKeys(
  publicKey: string,
  secretKey: string,
  ctx: { production: boolean; demo: boolean },
): { ok: true; environment: TenkiPayEnvironment } | { ok: false; error: string } {
  const pub = environmentOfKey(publicKey);
  const sec = environmentOfKey(secretKey);
  if (!pub || !publicKey.startsWith("pk_"))
    return { ok: false, error: "The public key must start with pk_test_ or pk_live_." };
  if (!sec || !secretKey.startsWith("sk_"))
    return { ok: false, error: "The secret key must start with sk_test_ or sk_live_." };
  if (pub !== sec)
    return { ok: false, error: "Use a matching pair: both test keys or both live keys." };
  if (pub === "LIVE" && !ctx.production)
    return { ok: false, error: "Live TenkiPay keys can only be used in production." };
  if (pub === "SANDBOX" && ctx.production && !ctx.demo)
    return {
      ok: false,
      error: "Sandbox TenkiPay keys can't be used in production (except the demo site).",
    };
  return { ok: true, environment: pub };
}
