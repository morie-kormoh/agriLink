import { csvResponse } from "@/lib/csv";
import { api } from "@/server/api";
import { requireActor } from "@/server/auth/actor";
import { searchRepayments } from "@/server/funding/repayments";

export const dynamic = "force-dynamic";

/** Repayments as on the page: single payments for the lender, monthly totals for partner and co-op. */
export const GET = api(async (request: Request) => {
  const { actor } = await requireActor();
  const q = Object.fromEntries(new URL(request.url).searchParams);
  const r = await searchRepayments(actor, { campaign: q.campaign, month: q.month }, 10_000);
  return r.names
    ? csvResponse(
        "campaign-repayments",
        ["date", "salonefarm_id", "farmer", "campaign", "loan", "amount_le"],
        r.items.map((p) => [
          p.createdAt,
          p.loan.farmer.agrilinkId,
          p.loan.farmer.fullName,
          p.loan.campaign!.ref,
          p.loan.ref,
          p.amountLe.toFixed(2),
        ]),
      )
    : csvResponse(
        "campaign-repayments",
        ["campaign", "month", "repayments", "total_le"],
        r.months.map((m) => [
          m.campaign.ref,
          m.month,
          m.few ? "<5" : m.count,
          m.few ? "" : m.totalLe,
        ]),
      );
});
