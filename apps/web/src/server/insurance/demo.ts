import "server-only";
import { type InsuranceProduct, prisma } from "@agrilink/db";
import type { Actor } from "@agrilink/validation/permissions";
import { reviewCampaign, saveCampaign, submitCampaign } from "../funding/campaigns";
import { createPledge, handlePledgeEvent } from "../funding/pledges";
import { saveInsuranceProduct, setInsuranceProductActive } from "./products";

/**
 * Demo only (seed:demo and "Reset demo"): rain cover on sale, cover for the input loan and an open
 * campaign. Products and campaigns end, so new ones are made when the old ones are nearly over.
 */
const DAY = 86_400_000;

async function actor(phone: string, role: Actor["role"]): Promise<Actor | null> {
  const m = await prisma.membership.findFirst({ where: { role, user: { phone } } });
  return m && { userId: m.userId, role, orgId: m.orgId };
}

export async function ensurePartnerDemo(): Promise<InsuranceProduct | null> {
  const [admin, insurer, partner, coop, lender, bombali, rice] = await Promise.all([
    actor("+23276000001", "SUPER_ADMIN"),
    actor("+23276000070", "INSURER"),
    actor("+23276000071", "FUNDING_PARTNER"),
    actor("+23276000002", "COOP_ADMIN"),
    actor("+23276000030", "LENDER_ADMIN"),
    prisma.district.findUnique({ where: { code: "BOM" } }),
    prisma.crop.findUnique({ where: { code: "RICE" } }),
  ]);
  if (!admin || !insurer || !partner || !coop || !lender || !bombali || !rice) return null;
  const loanProduct = await prisma.loanProduct.findFirst({
    where: { active: true, lenderOrgId: lender.orgId! },
    orderBy: { createdAt: "asc" },
  });
  const now = new Date();
  const month = (n: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + n, 1));

  const product = async (name: string, withLoan: boolean) => {
    const found = await prisma.insuranceProduct.findFirst({
      where: {
        insurerOrgId: insurer.orgId!,
        name,
        active: true,
        enrolBy: { gt: new Date(now.getTime() + 7 * DAY) },
      },
    });
    if (found || (withLoan && !loanProduct)) return found;
    const p = await saveInsuranceProduct(admin, {
      insurerOrgId: insurer.orgId!,
      name,
      description: "Demo product",
      type: "WEATHER_INDEX",
      districtIds: [bombali.id],
      cropIds: withLoan ? [] : [rice.id],
      premiumPct: 8,
      sumInsuredRule: withLoan ? "LOAN_AMOUNT" : "FIXED",
      fixedSumLe: withLoan ? null : "1500",
      triggerSpec: {
        metric: "RAINFALL_MM",
        direction: "BELOW",
        tiers: [
          { threshold: 100, payoutPct: 30 },
          { threshold: 50, payoutPct: 100 },
        ],
      },
      enrolBy: month(2),
      coverFrom: month(2),
      coverTo: new Date(month(7).getTime() - DAY),
      bundleWithLoanProductIds: withLoan ? [loanProduct!.id] : [],
    });
    await setInsuranceProductActive(admin, p.id, true);
    return prisma.insuranceProduct.findUniqueOrThrow({ where: { id: p.id } });
  };
  const rain = await product("Rice Rain Cover", false);
  await product("Loan Rain Cover", true);

  const open = await prisma.campaign.count({
    where: {
      cooperativeId: coop.orgId!,
      status: "LIVE",
      closesAt: { gt: new Date(now.getTime() + 7 * DAY) },
    },
  });
  if (!open && loanProduct) {
    const c = await saveCampaign(coop, {
      title: "Rice seed and fertiliser for 30 farmers",
      story:
        "Our co-op in Bombali grows rice on about 60 acres. Many members plant late because seed and fertiliser must be paid before the harvest brings in money.\n\nThis pool lets our lender give input vouchers to members at planting time. They repay from what they sell through the co-op.\n\nThis is a demo campaign. No real money is collected.",
      targetLe: "20000",
      expectedReturnPct: 4,
      riskDisclosure:
        "You can lose some or all of your money. The harvest can fail and farmers may then be unable to repay. Nobody guarantees repayment: not SaloneFarm, not the co-op, not the lender. You can't take your money out early.",
      partnerOrgId: partner.orgId!,
      loanProductId: loanProduct.id,
      opensAt: new Date(now.getTime() - DAY),
      closesAt: new Date(now.getTime() + 60 * DAY),
    });
    await submitCampaign(coop, c.id);
    await reviewCampaign(partner, c.id, { decision: "APPROVE" });
    await reviewCampaign(lender, c.id, { decision: "APPROVE" });
    for (const [i, amountLe] of ["2500", "4000", "1200"].entries()) {
      const p = await createPledge(
        c.slug,
        { name: `Demo backer ${i + 1}`, contact: "demo@example.com", amountLe, acceptRisk: true },
        "demo-seed",
      );
      await handlePledgeEvent(partner.orgId!, {
        eventId: `demo:${p.ref}`,
        type: "pledge.confirmed",
        pledgeRef: p.ref,
        partnerRef: `DEMO-${p.ref}`,
        amountLe,
      });
    }
  }
  return rain;
}
