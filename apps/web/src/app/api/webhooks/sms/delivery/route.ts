import { NextResponse } from "next/server";
import { api } from "@/server/api";
import { applyDeliveryReport } from "@/server/notify/service";
import { readWebhookBody, requireSmsWebhook } from "@/server/notify/webhook";

/** Delivery reports from the SMS aggregator (secret: SMS_WEBHOOK_SECRET). */
export const POST = api(async (request: Request) => {
  requireSmsWebhook(request);
  return NextResponse.json(await applyDeliveryReport(await readWebhookBody(request)));
});
