import { csvResponse } from "@/lib/csv";
import { api } from "@/server/api";
import { requireActor } from "@/server/auth/actor";
import { searchPledges } from "@/server/funding/pledges";

export const dynamic = "force-dynamic";

/** The pledges on the page, all of them. Backers' names only for those who see them on screen. */
export const GET = api(async (request: Request) => {
  const { actor } = await requireActor();
  const q = Object.fromEntries(new URL(request.url).searchParams);
  const r = await searchPledges(actor, { campaign: q.campaign, status: q.status, q: q.q }, 10_000);
  return csvResponse(
    "pledges",
    [
      "ref",
      ...(r.names ? ["payment_ref", "backer", "contact"] : []),
      "campaign",
      "amount_le",
      "paid_back_le",
      "status",
      "date",
    ],
    r.items.map((p) => [
      p.ref,
      ...(r.names ? [p.partnerRef, p.backerName, p.backerContact] : []),
      p.campaign.ref,
      p.amountLe.toFixed(2),
      p.repaidLe.toFixed(2),
      p.status,
      p.createdAt,
    ]),
  );
});
