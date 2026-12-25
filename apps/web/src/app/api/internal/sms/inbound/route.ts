import { NextResponse } from "next/server";
import { z } from "zod";
import { phoneSL } from "@agrilink/validation";
import { api, requireInternalToken } from "@/server/api";
import { handleInboundSms } from "@/server/channel/inbound";

/** Inbound SMS passed on by apps/ussd (Bearer INTERNAL_API_TOKEN). */
export const POST = api(async (request: Request) => {
  requireInternalToken(request);
  const sms = z
    .object({
      from: phoneSL,
      to: z.string().max(40).nullish(),
      text: z.string().max(500),
      providerRef: z.string().max(120).nullish(),
    })
    .parse(await request.json());
  return NextResponse.json(await handleInboundSms(sms));
});
