import { NextResponse } from "next/server";
import { z } from "zod";
import { api, requireInternalToken } from "@/server/api";
import { deliverNotification } from "@/server/notify/service";

/** Internal (apps/worker): send one queued SMS (SMS_EXECUTION=queue). */
export const POST = api(async (request: Request) => {
  requireInternalToken(request);
  const { notificationId } = z
    .object({ notificationId: z.string().min(1) })
    .parse(await request.json());
  return NextResponse.json({ sent: await deliverNotification(notificationId) });
});
