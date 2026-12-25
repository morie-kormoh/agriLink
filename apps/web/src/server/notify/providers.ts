import "server-only";
import { maskPhone } from "@agrilink/validation";
import { env } from "../env";

/**
 * SMS gateways (module 10). Which one sends is decided by SMS_PROVIDER:
 *   console – print to the server log (development, demo)
 *   memory  – keep in this process (automated tests)
 *   http    – a real aggregator with a JSON API (SMS_API_URL, SMS_API_KEY, SMS_SENDER_ID)
 */
export type SmsKind = "otp" | "invite" | "welcome" | "security" | "code" | "general";

export interface OutboundSms {
  to: string;
  body: string;
  kind: SmsKind;
  at: Date;
}

export interface DeliveryReport {
  providerRef: string;
  status: "SENT" | "DELIVERED" | "FAILED";
  error?: string;
}

export interface SmsProvider {
  name: string;
  send(
    to: string,
    body: string,
    opts: { senderId: string; kind: SmsKind },
  ): Promise<{
    providerRef: string | null;
  }>;
  /** Read the gateway's delivery report; null when it isn't one. */
  parseDeliveryReport(body: Record<string, unknown>): DeliveryReport | null;
}

const outbox: OutboundSms[] = [];
export const memoryOutbox = {
  all: (): readonly OutboundSms[] => outbox,
  clear: () => {
    outbox.length = 0;
  },
};

function text(v: unknown): string | null {
  return typeof v === "string" && v ? v : typeof v === "number" ? String(v) : null;
}

/** Field names differ between aggregators; these are the common spellings. */
function messageId(body: Record<string, unknown>): string | null {
  return (
    text(body.messageId) ??
    text(body.message_id) ??
    text(body.id) ??
    text(body.reference) ??
    (body.data && typeof body.data === "object"
      ? messageId(body.data as Record<string, unknown>)
      : null)
  );
}

function parseReport(body: Record<string, unknown>): DeliveryReport | null {
  const providerRef = messageId(body);
  const raw = (text(body.status) ?? text(body.deliveryStatus) ?? "").toLowerCase();
  if (!providerRef || !raw) return null;
  if (/^(delivered|delivrd|success)$/.test(raw)) return { providerRef, status: "DELIVERED" };
  if (/^(sent|accepted|submitted|buffered|queued|enroute|pending)$/.test(raw))
    return { providerRef, status: "SENT" };
  const error = text(body.failureReason) ?? text(body.error) ?? raw;
  return { providerRef, status: "FAILED", error: error.slice(0, 300) };
}

const consoleProvider: SmsProvider = {
  name: "console",
  async send(to, body, { kind }) {
    const prod = process.env.NODE_ENV === "production";
    const hide = prod && process.env.DEMO_MODE !== "true";
    const secret = kind === "otp" || kind === "code" || kind === "invite";
    console.info(
      `\n📱 [SMS → ${prod ? maskPhone(to) : to}] ${secret && hide ? "<code hidden>" : body}\n`,
    );
    return { providerRef: null };
  },
  parseDeliveryReport: parseReport,
};

const memoryProvider: SmsProvider = {
  name: "memory",
  async send(to, body, { kind }) {
    outbox.push({ to, body, kind, at: new Date() });
    return { providerRef: `mem-${crypto.randomUUID()}` };
  },
  parseDeliveryReport: parseReport,
};

const httpProvider: SmsProvider = {
  name: "http",
  async send(to, body, { senderId }) {
    const { SMS_API_URL, SMS_API_KEY } = env();
    if (!SMS_API_URL || !SMS_API_KEY)
      throw new Error("SMS_PROVIDER=http needs SMS_API_URL and SMS_API_KEY.");
    const res = await fetch(SMS_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${SMS_API_KEY}` },
      body: JSON.stringify({ to, from: senderId, message: body }),
      signal: AbortSignal.timeout(10_000),
    });
    // The gateway's answer can repeat the message, so only the status code is kept.
    if (!res.ok) throw new Error(`SMS gateway answered ${res.status}`);
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { providerRef: messageId(json) };
  },
  parseDeliveryReport: parseReport,
};

let override: SmsProvider | null = null;
/** Tests: replace the gateway (null = back to SMS_PROVIDER). */
export function setSmsProviderForTests(p: SmsProvider | null) {
  override = p;
}

export function smsProvider(): SmsProvider {
  if (override) return override;
  switch (env().SMS_PROVIDER) {
    case "memory":
      return memoryProvider;
    case "http":
      return httpProvider;
    default:
      return consoleProvider;
  }
}
