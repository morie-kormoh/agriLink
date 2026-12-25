import { normalizeSlPhone } from "@agrilink/validation";

export interface UssdRequest {
  sessionId: string;
  phone: string;
  /** Everything typed so far, joined with "*" */
  text: string;
}
export interface SmsRequest {
  from: string;
  to: string | null;
  text: string;
  providerRef: string | null;
}

/** One per aggregator: how it names its fields. Add a new one when the aggregator is chosen. */
export interface GatewayAdapter {
  ussd(body: Record<string, unknown>): UssdRequest | null;
  sms(body: Record<string, unknown>): SmsRequest | null;
  /** The menus answer "CON …" / "END …"; change it here for a gateway that wants something else. */
  reply(text: string): { type: string; body: string };
}

const str = (v: unknown, max = 200) =>
  typeof v === "string" || typeof v === "number" ? String(v).slice(0, max) : "";

/** The usual form fields: sessionId, serviceCode, phoneNumber, text; SMS: from, to, text, id. */
export const genericAdapter: GatewayAdapter = {
  ussd(b) {
    const phone = normalizeSlPhone(str(b.phoneNumber));
    const sessionId = str(b.sessionId, 100);
    return phone && sessionId ? { sessionId, phone, text: str(b.text, 2000) } : null;
  },
  sms(b) {
    const from = normalizeSlPhone(str(b.from));
    if (!from) return null;
    return {
      from,
      to: str(b.to, 40) || null,
      text: str(b.text, 500),
      providerRef: str(b.id, 120) || null,
    };
  },
  reply: (text) => ({ type: "text/plain", body: text }),
};
