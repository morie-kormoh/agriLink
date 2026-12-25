import "server-only";
import { safeEqual } from "../crypto";
import { env } from "../env";
import { AppError } from "../errors";

/**
 * The SMS aggregator proves who it is with SMS_WEBHOOK_SECRET, in the X-Webhook-Secret header or,
 * when it can only be given a URL, as ?secret=…
 */
export function requireSmsWebhook(request: Request) {
  const secret = env().SMS_WEBHOOK_SECRET;
  const given =
    request.headers.get("x-webhook-secret") ??
    new URL(request.url).searchParams.get("secret") ??
    "";
  if (!secret || !given || !safeEqual(given, secret))
    throw new AppError("UNAUTHENTICATED", "Invalid webhook secret.");
}

/** Aggregators post JSON or form fields. */
export async function readWebhookBody(request: Request): Promise<Record<string, unknown>> {
  const raw = (await request.text()).slice(0, 20_000);
  if ((request.headers.get("content-type") ?? "").includes("json")) {
    try {
      const v: unknown = JSON.parse(raw);
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* falls through to the error */
    }
    throw new AppError("VALIDATION", "Request body must be a JSON object.");
  }
  return Object.fromEntries(new URLSearchParams(raw));
}
