import { NextResponse } from "next/server";
import { z } from "zod";
import { phoneSL } from "@agrilink/validation";
import { api } from "@/server/api";
import { handleInboundSms } from "@/server/channel/inbound";
import { simulateUssd, simulatorEnabled, simulatorInbox } from "@/server/channel/simulator";
import { AppError, notFound } from "@/server/errors";
import { hitRateLimit } from "@/server/rate-limit";

const schema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("ussd"),
    phone: phoneSL,
    sessionId: z.uuid(),
    text: z.string().max(1000),
  }),
  z.object({ type: z.literal("sms"), phone: phoneSL, text: z.string().trim().min(1).max(160) }),
  z.object({ type: z.literal("inbox"), phone: phoneSL }),
]);

/** Demo only: the phone in the browser (/simulator). */
export const POST = api(async (request: Request) => {
  if (!simulatorEnabled()) throw notFound("Page");
  const b = schema.parse(await request.json());
  if (b.type !== "inbox") {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const rl = await hitRateLimit(`simulator:${ip}`, 300, 600);
    if (!rl.allowed) throw new AppError("RATE_LIMITED", "Too many requests. Wait a few minutes.");
  }
  let reply: string | null = null;
  if (b.type === "ussd") reply = await simulateUssd(b);
  if (b.type === "sms") await handleInboundSms({ from: b.phone, text: b.text });
  return NextResponse.json({ reply, inbox: await simulatorInbox(b.phone) });
});
