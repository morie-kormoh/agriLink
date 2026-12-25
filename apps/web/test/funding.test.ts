import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@agrilink/db";
import { POST as webhook } from "@/app/api/webhooks/crowdfunding/[orgId]/route";
import { saveLoanProduct } from "@/server/credit/products";
import { registerFarmer } from "@/server/farmers/service";
import {
  campaignForLoan,
  getCampaign,
  listCampaigns,
  markDeployed,
  publicCampaign,
  publicCampaigns,
  reviewCampaign,
  runCampaignJob,
  saveCampaign,
  submitCampaign,
} from "@/server/funding/campaigns";
import { createPledge, demoCheckout, searchPledges } from "@/server/funding/pledges";
import { searchRepayments } from "@/server/funding/repayments";
import { newWebhookSecret, savePartnerProfile, signPartnerBody } from "@/server/partners/service";
import {
  type Ref,
  addMember,
  ensureReference,
  farmerInput,
  makeOrgWithMember,
  resetDb,
} from "./helpers";

const DAY = 86_400_000;
let ref: Ref;
beforeAll(async () => {
  ref = await ensureReference();
});
beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

async function world() {
  const { actor: admin } = await makeOrgWithMember("PLATFORM", "SUPER_ADMIN");
  const { org: coop, actor: coopAdmin } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
  const { actor: staff } = await addMember(coop.id, "COOP_STAFF");
  const { org: bank, actor: lender } = await makeOrgWithMember("LENDER", "LENDER_ADMIN");
  const { org: partnerOrg, actor: partner } = await makeOrgWithMember(
    "CROWDFUND_PARTNER",
    "FUNDING_PARTNER",
  );
  const profile = {
    licenceNo: "BSL-SANDBOX-1",
    licenceChecked: true,
    checkoutUrl: "https://partner.example/checkout",
  };
  await savePartnerProfile(admin, partnerOrg.id, profile);
  const secret = await newWebhookSecret(admin, partnerOrg.id);
  const product = await saveLoanProduct(lender, {
    name: "Input loan",
    purpose: "INPUTS",
    minAmountLe: "100",
    firstCycleMaxLe: "1000",
    maxAmountLe: "3000",
    graduationPct: 50,
    flatFeePct: 10,
    minBand: "BUILDING",
    maxDebtToIncomePct: 40,
    maxRepaymentPctPerSale: 50,
    voucherValidDays: 60,
    allowedCategories: ["SEED"],
  });
  const input = {
    title: "Seed for 40 rice farmers",
    story: "Our members need good seed before the rains. ".repeat(4),
    targetLe: "1000",
    expectedReturnPct: 5,
    riskDisclosure:
      "You can lose all of your money. Harvests fail and farmers may not be able to repay. ".repeat(
        2,
      ),
    partnerOrgId: partnerOrg.id,
    loanProductId: product.id,
    opensAt: new Date(Date.now() - DAY),
    closesAt: new Date(Date.now() + 30 * DAY),
  };
  let n = 0;
  const send = (event: object, key = secret) => {
    const raw = JSON.stringify({ eventId: `e${++n}`, partnerRef: "P1", ...event });
    const ts = String(Math.floor(Date.now() / 1000));
    return webhook(
      new Request("http://localhost/x", {
        method: "POST",
        body: raw,
        headers: {
          "x-agrilink-timestamp": ts,
          "x-agrilink-signature": signPartnerBody(key, ts, raw),
        },
      }),
      { params: Promise.resolve({ orgId: partnerOrg.id }) },
    );
  };
  const live = async () => {
    const c = await saveCampaign(coopAdmin, input);
    await submitCampaign(coopAdmin, c.id);
    await reviewCampaign(partner, c.id, { decision: "APPROVE" });
    await reviewCampaign(lender, c.id, { decision: "APPROVE" });
    return prisma.campaign.findUniqueOrThrow({ where: { id: c.id } });
  };
  const status = async (id: string) =>
    (await prisma.campaign.findUniqueOrThrow({ where: { id } })).status;
  return {
    admin,
    coop,
    coopAdmin,
    staff,
    bank,
    lender,
    partnerOrg,
    partner,
    profile,
    product,
    input,
    send,
    live,
    status,
  };
}
const backer = (amountLe: string) => ({
  name: "Fatu Cole",
  contact: "fatu@example.com",
  amountLe,
  acceptRisk: true as const,
});

describe("campaigns", () => {
  it("go live only when both the partner and the lender agree", async () => {
    const w = await world();
    await expect(saveCampaign(w.staff, w.input)).rejects.toThrow();
    const c = await saveCampaign(w.coopAdmin, w.input);
    expect(await listCampaigns(w.partner)).toHaveLength(0); // drafts are the co-op's own
    await submitCampaign(w.coopAdmin, c.id);
    await expect(saveCampaign(w.coopAdmin, w.input, c.id)).rejects.toThrow(/draft/);
    await expect(reviewCampaign(w.coopAdmin, c.id, { decision: "APPROVE" })).rejects.toThrow();
    await reviewCampaign(w.partner, c.id, { decision: "APPROVE" });
    expect(await publicCampaigns()).toHaveLength(0);
    await reviewCampaign(w.lender, c.id, { decision: "RETURN", note: "Lower the target" });
    expect(await getCampaign(w.coopAdmin, c.id)).toMatchObject({
      status: "DRAFT",
      reviewNote: "Lower the target",
      partnerApprovedAt: null,
    });
    await submitCampaign(w.coopAdmin, c.id);
    await reviewCampaign(w.lender, c.id, { decision: "APPROVE" });
    expect(await w.status(c.id)).toBe("SUBMITTED");
    await reviewCampaign(w.partner, c.id, { decision: "APPROVE" });
    expect(await w.status(c.id)).toBe("LIVE");
    const other = await makeOrgWithMember("CROWDFUND_PARTNER", "FUNDING_PARTNER");
    await expect(getCampaign(other.actor, c.id)).rejects.toThrow(/not found/);
  });

  it("need a partner with a checked licence, also while they run", async () => {
    const w = await world();
    const c = await w.live();
    await savePartnerProfile(w.admin, w.partnerOrg.id, { ...w.profile, licenceChecked: false });
    await expect(createPledge(c.slug, backer("100"), "1")).rejects.toThrow(/not taking pledges/);
    await expect(saveCampaign(w.coopAdmin, w.input)).rejects.toThrow(/licence/);
  });
});

describe("pledges", () => {
  it("send the backer to the partner with no personal data in the address", async () => {
    const w = await world();
    const c = await w.live();
    await expect(
      createPledge(c.slug, { ...backer("100"), acceptRisk: false as never }, "1"),
    ).rejects.toThrow();
    await expect(createPledge(c.slug, backer("1001"), "1")).rejects.toThrow(/still needed/);
    const p = await createPledge(c.slug, backer("400"), "1");
    expect(p.url).toBe(`https://partner.example/checkout?ref=${p.ref}&amount=400.00&currency=SLE`);
    expect((await publicCampaign(c.slug))!.raisedLe.toFixed(2)).toBe("0.00"); // a promise is not money
    await expect(demoCheckout(p.ref, true)).rejects.toThrow(); // never outside the demo
    expect((await searchPledges(w.partner, { campaign: c.id })).items[0]).toMatchObject({
      backerName: expect.any(String),
    });
    // The co-op sees the amounts, not who gave; the lender has no pledges page; others see nothing.
    const coop = await searchPledges(w.coopAdmin, {});
    expect(coop.items).toMatchObject([{ ref: p.ref }]);
    expect(coop.items[0]).not.toHaveProperty("backerName");
    expect(coop.items[0]).not.toHaveProperty("backerContact");
    await expect(searchPledges(w.lender, {})).rejects.toThrow();
    const other = await makeOrgWithMember("CROWDFUND_PARTNER", "FUNDING_PARTNER");
    expect((await searchPledges(other.actor, { campaign: c.id })).total).toBe(0);
  });

  it("count only what the partner confirms, once, with the right amount and signature", async () => {
    const w = await world();
    const c = await w.live();
    const [a, b] = [
      await createPledge(c.slug, backer("400"), "1"),
      await createPledge(c.slug, backer("600"), "1"),
    ];
    const ok = { type: "pledge.confirmed", pledgeRef: a.ref, amountLe: "400", eventId: "same" };
    expect((await w.send(ok, "wrong")).status).toBe(401);
    expect((await w.send({ ...ok, eventId: "x", amountLe: "40" })).status).toBe(422);
    expect(await (await w.send(ok)).json()).toMatchObject({
      duplicate: false,
      result: { raisedLe: "400.00" },
    });
    expect(await (await w.send(ok)).json()).toMatchObject({ duplicate: true });
    expect((await w.send({ ...ok, eventId: "y" })).status).toBe(409);
    await w.send({ type: "pledge.confirmed", pledgeRef: b.ref, amountLe: "600" });
    expect(await w.status(c.id)).toBe("FUNDED");
    await expect(createPledge(c.slug, backer("10"), "1")).rejects.toThrow(/not taking/);
    // A refund opens it again; another partner can't touch it.
    await w.send({ type: "pledge.refunded", pledgeRef: b.ref, amountLe: "600" });
    expect(await prisma.campaign.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({
      status: "LIVE",
    });
    expect((await publicCampaign(c.slug))!.raisedLe.toFixed(2)).toBe("400.00");
    await runCampaignJob(new Date(Date.now() + 40 * DAY));
    expect(await w.status(c.id)).toBe("UNFUNDED");
  });

  it("fund the co-op's loans up to the pool, and report without names", async () => {
    const w = await world();
    const c = await w.live();
    const p = await createPledge(c.slug, backer("1000"), "1");
    await expect(markDeployed(w.partner, c.id, "TRX-1")).rejects.toThrow(/fully funded/);
    await w.send({ type: "pledge.confirmed", pledgeRef: p.ref, amountLe: "1000" });
    const pick = (amountLe: string, cooperativeId: string | null = w.coop.id) =>
      prisma.$transaction((tx) =>
        campaignForLoan(tx, { loanProductId: w.product.id, cooperativeId, amountLe }),
      );
    expect(await pick("600")).toBeNull();
    await markDeployed(w.partner, c.id, "TRX-1");
    expect(await pick("600")).toBe(c.id);
    expect(await pick("600", null)).toBeNull();
    const { farmer } = await registerFarmer(w.staff, farmerInput(ref));
    const loan = await prisma.loan.create({
      data: {
        ref: "LN-1",
        farmerId: farmer.id,
        productId: w.product.id,
        lenderOrgId: w.bank.id,
        status: "REPAYING",
        requestedLe: 600,
        approvedLe: 600,
        totalDueLe: 660,
        repaidLe: 330,
        season: "2027-MAIN",
        campaignId: c.id,
        appliedVia: "FARMER_APPLICATION",
        repayments: { create: { amountLe: 330, source: "HARVEST_SPLIT" } },
      },
    });
    expect(loan.campaignId).toBe(c.id);
    expect(await pick("600")).toBeNull(); // 600 of 1,000 used
    expect(await pick("400")).toBe(c.id);
    await runCampaignJob();
    expect(await w.status(c.id)).toBe("REPAYING");
    const report = await searchRepayments(w.partner, { campaign: c.id });
    expect(report).toMatchObject({
      totals: { farmers: 1, lentLe: "600.00", repaidPct: 50, leftLe: "330.00" },
      months: [{ count: 1, totalLe: "330.00", few: false }],
      items: [],
    });
    // The lender knows its borrower. For the co-op one farmer is too few to show.
    expect((await searchRepayments(w.lender, {})).items).toMatchObject([
      { loan: { ref: "LN-1", farmer: { fullName: farmer.fullName } } },
    ]);
    const coopView = await searchRepayments(w.coopAdmin, {});
    expect(coopView).toMatchObject({ totals: null, months: [{ few: true }], items: [] });
    expect(JSON.stringify(coopView)).not.toContain(farmer.fullName);
    const elsewhere = await makeOrgWithMember("LENDER", "LENDER_ADMIN");
    expect((await searchRepayments(elsewhere.actor, { campaign: c.id })).total).toBe(0);
    expect(JSON.stringify(report)).not.toContain(farmer.fullName);
    // One farmer could be recognised: the public page shows no numbers.
    expect(await publicCampaign(c.slug)).toMatchObject({ impact: null, fewFarmers: true });
    expect(
      (await w.send({ type: "pledge.refunded", pledgeRef: p.ref, amountLe: "1000" })).status,
    ).toBe(409);
    await w.send({ type: "pledge.repaid", pledgeRef: p.ref, amountLe: "330" });
    expect((await searchPledges(w.partner, {})).items[0]).toMatchObject({ status: "CONFIRMED" });
  });
});
