import { NextResponse } from "next/server";
import { readingFeedSchema } from "@agrilink/validation";
import { api } from "@/server/api";
import { recordReadings } from "@/server/insurance/claims";
import { oncePerEvent, verifiedPartnerBody } from "@/server/partners/service";

/** Rain or harvest numbers from an insurer's own system. A trigger pays covered farmers directly. */
export const POST = api(
  async (request: Request, { params }: { params: Promise<{ orgId: string }> }) => {
    const { orgId } = await params;
    const feed = readingFeedSchema.parse(await verifiedPartnerBody(request, orgId, "INSURER"));
    const event = { eventId: feed.eventId, type: "readings" };
    const done = await oncePerEvent(orgId, event, feed, () =>
      recordReadings({ orgId, actor: null, source: "INSURER_FEED" }, feed.readings),
    );
    return NextResponse.json({ ok: true, ...done });
  },
);
