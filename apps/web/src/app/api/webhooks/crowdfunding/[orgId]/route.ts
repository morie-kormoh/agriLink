import { NextResponse } from "next/server";
import { api } from "@/server/api";
import { handlePledgeEvent } from "@/server/funding/pledges";
import { verifiedPartnerBody } from "@/server/partners/service";

/** Pledge events from a licensed crowdfunding partner, signed with that partner's own secret. */
export const POST = api(
  async (request: Request, { params }: { params: Promise<{ orgId: string }> }) => {
    const { orgId } = await params;
    const body = await verifiedPartnerBody(request, orgId, "CROWDFUND_PARTNER");
    return NextResponse.json({ ok: true, ...(await handlePledgeEvent(orgId, body)) });
  },
);
