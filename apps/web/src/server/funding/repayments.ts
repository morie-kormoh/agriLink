import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import { type Actor, can } from "@agrilink/validation/permissions";
import { MIN_GROUP, campaignScope } from "./campaigns";

/**
 * What farmers paid back on loans that came from a campaign (module 12).
 * The lender (its own loans) and SaloneFarm see each payment with the farmer; the crowdfunding partner and
 * the co-op see totals per month and campaign, never a farmer.
 */
export interface RepaymentFilter {
  campaign?: string;
  /** YYYY-MM */
  month?: string;
  page?: number;
}
export const seesFarmers = (actor: Actor) => can(actor, "loan.read");

export async function searchRepayments(actor: Actor, f: RepaymentFilter, pageSize = 25) {
  const names = seesFarmers(actor);
  const campaigns = await prisma.campaign.findMany({
    where: { AND: [campaignScope(actor), { status: { notIn: ["DRAFT", "SUBMITTED"] } }] },
    orderBy: { createdAt: "desc" },
    select: { id: true, ref: true, title: true },
  });
  const ids = campaigns.filter((c) => !f.campaign || c.id === f.campaign).map((c) => c.id);
  const loans = await prisma.loan.findMany({
    where: { campaignId: { in: ids }, status: { notIn: ["CANCELLED", "DECLINED"] } },
    select: { farmerId: true, approvedLe: true, totalDueLe: true, repaidLe: true },
  });
  const all = await prisma.$queryRaw<
    { month: string; campaignId: string; count: number; farmers: number; totalLe: string }[]
  >`
    SELECT to_char(r."createdAt", 'YYYY-MM') "month", l."campaignId", count(*)::int "count",
      count(DISTINCT l."farmerId")::int "farmers", sum(r."amountLe")::text "totalLe"
    FROM "LoanRepayment" r JOIN "Loan" l ON l.id = r."loanId"
    WHERE l."campaignId" = ANY(${ids}) GROUP BY 1, 2 ORDER BY 1 DESC, 2`;
  const month = all.some((m) => m.month === f.month) ? f.month : undefined;
  const byId = new Map(campaigns.map((c) => [c.id, c]));
  // The partner pays backers with these totals, so it gets them all. A co-op knows its members:
  // a month in which only a few paid would show who did.
  const hide = !names && !can(actor, "campaign.service");
  const hidden = new Set<(typeof all)[number]>();
  if (hide)
    for (const id of ids) {
      const own = all.filter((m) => m.campaignId === id).sort((a, b) => a.farmers - b.farmers);
      const small = own.filter((m) => m.farmers < MIN_GROUP).length;
      // One hidden month could be worked out from the total, so the next smallest is hidden too.
      for (const m of own.slice(0, small === 1 ? 2 : small)) hidden.add(m);
    }
  const months = all
    .filter((m) => !month || m.month === month)
    .map((m) => ({
      month: m.month,
      campaign: byId.get(m.campaignId)!,
      few: hidden.has(m),
      count: m.count,
      totalLe: new Prisma.Decimal(m.totalLe).toFixed(2),
    }));
  const sum = (pick: (l: (typeof loans)[number]) => Prisma.Decimal | null) =>
    loans.reduce((s, l) => s.plus(pick(l) ?? 0), new Prisma.Decimal(0));
  const [due, repaid] = [sum((l) => l.totalDueLe), sum((l) => l.repaidLe)];
  const farmers = new Set(loans.map((l) => l.farmerId)).size;
  const totals =
    hide && farmers > 0 && farmers < MIN_GROUP
      ? null
      : {
          farmers,
          lentLe: sum((l) => l.approvedLe).toFixed(2),
          repaidLe: repaid.toFixed(2),
          leftLe: Prisma.Decimal.max(due.minus(repaid), 0).toFixed(2),
          repaidPct: due.gt(0) ? Math.min(100, Math.floor(repaid.div(due).mul(100).toNumber())) : 0,
        };

  const where: Prisma.LoanRepaymentWhereInput = {
    loan: { campaignId: { in: ids } },
    ...(month
      ? {
          createdAt: {
            gte: new Date(`${month}-01T00:00:00Z`),
            lt: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)),
          },
        }
      : {}),
  };
  const total = names ? await prisma.loanRepayment.count({ where }) : 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(f.page || 1)), pages);
  const items = names
    ? await prisma.loanRepayment.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          amountLe: true,
          createdAt: true,
          loan: {
            select: {
              ref: true,
              totalDueLe: true,
              repaidLe: true,
              farmer: { select: { agrilinkId: true, fullName: true } },
              campaign: { select: { id: true, ref: true, title: true } },
            },
          },
        },
      })
    : [];
  return {
    campaigns,
    monthsWithPayments: [...new Set(all.map((m) => m.month))],
    totals,
    months,
    names,
    items,
    total,
    page,
    pages,
  };
}
