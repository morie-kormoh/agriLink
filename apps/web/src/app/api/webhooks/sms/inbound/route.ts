import { NextResponse } from "next/server";
import { normalizeSlPhone } from "@agrilink/validation";
import { api } from "@/server/api";
import { handleInboundSms } from "@/server/channel/inbound";
import { AppError } from "@/server/errors";
import { readWebhookBody, requireSmsWebhook } from "@/server/notify/webhook";

/**
 * SMS from a phone, posted by the aggregator (SMS_WEBHOOK_SECRET). JSON or form fields:
 * from, to, text (or message), id (or messageId).
 */
export const POST = api(async (request: Request) => {
  requireSmsWebhook(request);
  const b = await readWebhookBody(request);
  const str = (v: unknown) =>
    typeof v === "string" || typeof v === "number" ? String(v).slice(0, 500) : "";
  // Form posts turn "+232…" into " 232…"; the number is read from its digits.
  const from = normalizeSlPhone(str(b.from));
  if (!from) throw new AppError("VALIDATION", "from must be a Sierra Leone phone number.");
  const result = await handleInboundSms({
    from,
    to: str(b.to) || null,
    text: str(b.text ?? b.message),
    providerRef: str(b.id ?? b.messageId) || null,
  });
  return NextResponse.json({ handledAs: result.handledAs });
});
