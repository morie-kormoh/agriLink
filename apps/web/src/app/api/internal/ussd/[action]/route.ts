import { NextResponse } from "next/server";
import { z } from "zod";
import { ChannelError } from "@agrilink/ussd-menu";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignature } from "@agrilink/ussd-menu/sign";
import { phoneSL } from "@agrilink/validation";
import { api, requireInternalToken } from "@/server/api";
import { saveUssdLog } from "@/server/channel/sessions";
import { isUssdAction, runUssdAction } from "@/server/channel/ussd";
import { env } from "@/server/env";
import { AppError, notFound } from "@/server/errors";

const callSchema = z.object({
  phone: phoneSL,
  role: z.enum(["FARMER", "AGRO_DEALER", "AGENT"]).nullable(),
  locale: z.enum(["en", "kri"]),
  input: z.record(z.string(), z.unknown()),
});
const logSchema = z.object({
  sessionId: z.string().min(1).max(100),
  phone: phoneSL,
  steps: z
    .array(z.object({ state: z.string().max(40), input: z.string().max(60), at: z.string() }))
    .max(500),
  lastState: z.string().max(40),
  outcome: z.enum(["COMPLETED", "ERROR"]).nullable(),
  durationMs: z.number().int().min(0),
});

/**
 * Internal: apps/ussd calls the services here (module 09). Bearer INTERNAL_API_TOKEN and an HMAC
 * over time, path and body, valid for 5 minutes. `log` stores the session steps (PINs masked).
 */
export const POST = api(async (request: Request, ctx: { params: Promise<{ action: string }> }) => {
  requireInternalToken(request);
  const { action } = await ctx.params;
  const body = await request.text();
  const signed = verifySignature(env().INTERNAL_API_TOKEN, {
    timestamp: request.headers.get(TIMESTAMP_HEADER),
    signature: request.headers.get(SIGNATURE_HEADER),
    path: `/api/internal/ussd/${action}`,
    body,
  });
  if (!signed) throw new AppError("UNAUTHENTICATED", "Invalid signature.");
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw new AppError("VALIDATION", "Request body must be JSON.");
  }
  if (action === "log") {
    await saveUssdLog(logSchema.parse(json));
    return NextResponse.json({ data: null });
  }
  if (!isUssdAction(action)) throw notFound("Action");
  const { input, ...who } = callSchema.parse(json);
  try {
    return NextResponse.json({ data: await runUssdAction(action, who, input as never) });
  } catch (e) {
    // A refusal for the person, not a fault of the call.
    if (e instanceof ChannelError)
      return NextResponse.json({ refused: { code: e.code, message: e.message } });
    throw e;
  }
});
