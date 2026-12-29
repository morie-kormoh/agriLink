import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@agrilink/db";
import { POST as webhook } from "@/app/api/webhooks/crowdfunding/[orgId]/route";
import { saveLoanProduct } from "@/server/credit/products";
import { registerFarmer } from "@/server/farmers/service";
import {
  campaignForLoan,
  finishCampaign,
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
import { checkPledge, createPledge, demoCheckout, searchPledges } from "@/server/funding/pledges";
import {
  previewCampaignPayback,
  recordCampaignPayback,
  recordPledgePayback,
} from "@/server/funding/paybacks";
import {
  answerProblem,
  askCorrection,
  decideCorrection,
  listProblems,
  pledgeDetail,
  reportProblem,
  solveProblem,
} from "@/server/funding/problems";
import { splitByWeight } from "@/server/funding/split";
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

  it("show a backer their own pledge, only with both the code and the contact", async () => {
    const w = await world();
    const c = await w.live();
    const p = await createPledge(c.slug, backer("400"), "1");
    const q = await createPledge(c.slug, { ...backer("0,100"), contact: "076 123456" }, "1");
    expect(q.amountLe).toBe("100.00"); // as saved, however it was typed
    await w.send({
      type: "pledge.confirmed",
      pledgeRef: p.ref,
      amountLe: "400",
      partnerRef: "FS-77",
    });
    const typed = ` ${p.ref.slice(4).toLowerCase()} `; // no PLG-, small letters
    const seen = await checkPledge({ code: typed, contact: "Fatu@Example.com" }, "2");
    expect(seen).toMatchObject({
      ref: p.ref,
      status: "CONFIRMED",
      amountLe: "400.00",
      repaidLe: "0.00",
      partnerRef: "FS-77",
      campaign: { raisedLe: "400.00", targetLe: "1000.00" },
    });
    expect(JSON.stringify(seen)).not.toMatch(/Fatu|example\.com/i);
    expect(await checkPledge({ code: q.ref, contact: "+23276123456" }, "2")).toMatchObject({
      status: "PLEDGED",
    });
    // A wrong contact and a code that does not exist look the same.
    const no = /No pledge fits/;
    await expect(checkPledge({ code: p.ref, contact: "076123456" }, "2")).rejects.toThrow(no);
    await expect(
      checkPledge({ code: "PLG-0000000000", contact: "fatu@example.com" }, "2"),
    ).rejects.toThrow(no);
    // Guessing the contact of a known code stops, also from many addresses.
    for (let i = 0; i < 30; i++)
      await checkPledge({ code: p.ref, contact: `guess${i}@x.sl` }, `ip${i}`).catch(() => null);
    await expect(checkPledge({ code: p.ref, contact: "fatu@example.com" }, "new")).rejects.toThrow(
      /Too many/,
    );
  });

  it("can be found by code, and by payment reference where that is shown", async () => {
    const w = await world();
    const c = await w.live();
    const p = await createPledge(c.slug, backer("400"), "1");
    await createPledge(c.slug, backer("100"), "1");
    await w.send({
      type: "pledge.confirmed",
      pledgeRef: p.ref,
      amountLe: "400",
      partnerRef: "FS-77",
    });
    const byCode = await searchPledges(w.partner, { q: ` ${p.ref.toLowerCase()} ` });
    expect(byCode).toMatchObject({ total: 1, totals: { paidLe: "400.00", waitingLe: "0.00" } });
    expect(byCode.items[0]).toMatchObject({ ref: p.ref, partnerRef: "FS-77" });
    expect((await searchPledges(w.partner, { q: "fs-77" })).total).toBe(1);
    // The co-op finds by code only.
    const coop = await searchPledges(w.coopAdmin, { q: p.ref });
    expect(coop.total).toBe(1);
    expect(coop.items[0]).not.toHaveProperty("partnerRef");
    expect((await searchPledges(w.coopAdmin, { q: "FS-77" })).total).toBe(0);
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

describe("paying backers back", () => {
  it("shares by weight to the cent, and never above what is left", () => {
    const row = (weight: bigint, left = weight) => ({ weight, left });
    expect(splitByWeight(100n, [row(300n), row(300n), row(300n)])).toEqual([34n, 33n, 33n]);
    // The first can only take 10: the others share the rest 1 to 2.
    expect(splitByWeight(100n, [row(500n, 10n), row(100n), row(200n)])).toEqual([10n, 30n, 60n]);
    expect(splitByWeight(700n, [row(300n), row(400n)])).toEqual([300n, 400n]);
    expect(splitByWeight(5n, [row(300n, 0n), row(1n, 5n)])).toEqual([0n, 5n]);
  });

  async function lent(farmersPaid = 2000) {
    const w = await world();
    const c = await w.live();
    const [a, b] = [
      await createPledge(c.slug, backer("400"), "1"),
      await createPledge(c.slug, backer("600"), "1"),
    ];
    for (const p of [a, b])
      await w.send({ type: "pledge.confirmed", pledgeRef: p.ref, amountLe: p.amountLe });
    await markDeployed(w.partner, c.id, "TRX-1");
    const { farmer } = await registerFarmer(w.staff, farmerInput(ref));
    const loan = await prisma.loan.create({
      data: {
        ref: "LN-1",
        farmerId: farmer.id,
        productId: w.product.id,
        lenderOrgId: w.bank.id,
        status: "REPAYING",
        requestedLe: 1000,
        approvedLe: 1000,
        totalDueLe: 2000,
        repaidLe: farmersPaid,
        season: "2027-MAIN",
        campaignId: c.id,
        appliedVia: "FARMER_APPLICATION",
      },
    });
    const pledge = (r: string) => prisma.pledge.findUniqueOrThrow({ where: { ref: r } });
    const paid = async () => [
      (await pledge(a.ref)).repaidLe.toFixed(2),
      (await pledge(b.ref)).repaidLe.toFixed(2),
    ];
    return { w, c, a, b, loan, pledge, paid };
  }

  it("only from what the farmers repaid, by hand and from the partner's system", async () => {
    const { w, c, a, loan, pledge, paid } = await lent(0);
    const { id } = await pledge(a.ref);
    const one = (amountLe: string, reference: string) =>
      recordPledgePayback(w.partner, id, { amountLe, reference });
    const system = async (amountLe: string) =>
      (await w.send({ type: "pledge.repaid", pledgeRef: a.ref, amountLe })).status;
    await expect(one("1", "R-1")).rejects.toThrow("Farmers have repaid Le 0 so far. Only Le 0");
    await expect(previewCampaignPayback(w.partner, c.id, "1")).rejects.toThrow(/Only Le 0 of it/);
    expect(await system("1")).toBe(409);
    await prisma.loan.update({ where: { id: loan.id }, data: { repaidLe: 300 } });
    await one("100", "R-1");
    expect(await system("150")).toBe(200);
    await expect(one("51", "R-2")).rejects.toThrow("Only Le 50 of it can be paid back now");
    const { seen } = await previewCampaignPayback(w.partner, c.id, "50");
    await recordCampaignPayback(w.partner, c.id, { amountLe: "50", reference: "ALL", seen });
    expect(await paid()).toEqual(["270.00", "30.00"]);
    // The backer sees how far it is, without a number that points at one farmer.
    const mine = { code: a.ref, contact: "fatu@example.com" };
    expect(await checkPledge(mine, "9")).toMatchObject({
      status: "CONFIRMED",
      repaidLe: "270.00",
      campaign: { farmersRepaidPct: null },
    });
    await prisma.loan.update({ where: { id: loan.id }, data: { repaidLe: 2000 } });
    await one("130", "R-3");
    expect((await checkPledge(mine, "9")).status).toBe("REPAID");
  });

  it("one backer: up to the money and the expected return, each payment once", async () => {
    const { w, c, a, pledge } = await lent();
    const { id } = await pledge(a.ref);
    const pay = (amountLe: string, reference: string, who = w.partner) =>
      recordPledgePayback(who, id, { amountLe, reference });
    await expect(pay("10", "R-1", w.coopAdmin)).rejects.toThrow();
    await expect(pay("10", "R-1", w.admin)).rejects.toThrow();
    const other = await makeOrgWithMember("CROWDFUND_PARTNER", "FUNDING_PARTNER");
    await expect(pay("10", "R-1", other.actor)).rejects.toThrow(/not found/);
    await expect(pay("421", "R-1")).rejects.toThrow("Only Le 420 is left"); // 400 and 5%
    await pay("400", "R-1");
    expect((await pledge(a.ref)).status).toBe("REPAID");
    await expect(pay("10", "r-1")).rejects.toThrow(/already recorded/);
    await pay("5", "R-2"); // a return after the full amount
    // The partner's system can do the same, and its payment is not typed in again.
    const sent = await w.send({
      type: "pledge.repaid",
      pledgeRef: a.ref,
      amountLe: "5",
      partnerRef: "R-3",
    });
    expect(sent.status).toBe(200);
    await expect(pay("5", "R-3")).rejects.toThrow(/already recorded/);
    expect(await pledge(a.ref)).toMatchObject({ status: "REPAID" });
    expect((await pledge(a.ref)).repaidLe.toFixed(2)).toBe("410.00");
    expect((await publicCampaign(c.slug))!.raisedLe.toFixed(2)).toBe("1000.00");
  });

  it("everyone: saves the shares that were shown, or nothing", async () => {
    const { w, c, a, pledge, paid } = await lent();
    const total = { amountLe: "500", reference: "ALL-1" };
    const shown = await previewCampaignPayback(w.partner, c.id, "500");
    expect(shown.lines.map((l) => l.amountLe)).toEqual(["200.00", "300.00"]);
    expect(await paid()).toEqual(["0.00", "0.00"]);
    await expect(previewCampaignPayback(w.coopAdmin, c.id, "500")).rejects.toThrow();
    await expect(previewCampaignPayback(w.partner, c.id, "1051")).rejects.toThrow(/Only Le 1,050/);
    // One got everything meanwhile: the shares on the screen are old.
    await recordPledgePayback(w.partner, (await pledge(a.ref)).id, {
      amountLe: "420",
      reference: "ONE",
    });
    await expect(
      recordCampaignPayback(w.partner, c.id, { ...total, seen: shown.seen }),
    ).rejects.toThrow(/shares changed/);
    expect(await paid()).toEqual(["420.00", "0.00"]);
    const again = await previewCampaignPayback(w.partner, c.id, "500");
    const save = () => recordCampaignPayback(w.partner, c.id, { ...total, seen: again.seen });
    const both = await Promise.allSettled([save(), save()]); // a double click
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await paid()).toEqual(["420.00", "500.00"]);
    expect((await searchPledges(w.partner, {})).totals.paidBackLe).toBe("920.00");
  });

  it("closing needs the missing amount to be named, and ends paybacks", async () => {
    const { w, c, a, pledge } = await lent();
    await expect(finishCampaign(w.partner, c.id)).rejects.toThrow("Backers still miss Le 1,000");
    const { seen } = await previewCampaignPayback(w.partner, c.id, "500");
    await recordCampaignPayback(w.partner, c.id, { amountLe: "500", reference: "ALL-1", seen });
    await expect(finishCampaign(w.partner, c.id, "1000.00")).rejects.toThrow("miss Le 500");
    await finishCampaign(w.partner, c.id, "500.00");
    expect(await w.status(c.id)).toBe("CLOSED");
    await expect(
      recordPledgePayback(w.partner, (await pledge(a.ref)).id, {
        amountLe: "1",
        reference: "LATE",
      }),
    ).rejects.toThrow(/not paying people back/);
  });

  it("a problem: the backer reports, the partner answers, SaloneFarm solves", async () => {
    const { w, a } = await lent();
    const mine = { code: a.ref, contact: "fatu@example.com" };
    const report = {
      ...mine,
      reason: "PAYBACK_MISSING" as const,
      message: "I did not get the money.",
    };
    await expect(reportProblem({ ...report, contact: "x@y.sl" }, "1")).rejects.toThrow(/No pledge/);
    const twice = await Promise.allSettled([
      reportProblem(report, "1"),
      reportProblem(report, "1"),
    ]);
    expect(twice.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const [x] = (await listProblems(w.partner, {})).items;
    expect(x).toMatchObject({ status: "OPEN", pledge: { ref: a.ref } });
    for (const actor of [w.admin, w.partner])
      expect(
        await prisma.notification.count({
          where: { userId: actor.userId, templateKey: "pledge.problem" },
        }),
      ).toBe(1);
    // Others see nothing and can do nothing.
    await expect(listProblems(w.coopAdmin, {})).rejects.toThrow();
    const other = await makeOrgWithMember("CROWDFUND_PARTNER", "FUNDING_PARTNER");
    expect((await listProblems(other.actor, {})).items).toEqual([]);
    const answer = { answer: "Sent on Monday.", reference: "MM-9" };
    await expect(answerProblem(other.actor, x!.id, answer)).rejects.toThrow(/not found/);
    await expect(solveProblem(w.partner, x!.id, { resolution: "Fine now" })).rejects.toThrow();
    await answerProblem(w.partner, x!.id, answer);
    await solveProblem(w.admin, x!.id, { resolution: "The money arrived on Tuesday." });
    await expect(answerProblem(w.partner, x!.id, answer)).rejects.toThrow(/already solved/);
    expect((await checkPledge(mine, "1")).problems).toMatchObject([
      { status: "SOLVED", answerReference: "MM-9", resolution: "The money arrived on Tuesday." },
    ]);
    expect((await listProblems(w.admin, {})).items).toEqual([]);
    expect((await listProblems(w.admin, { status: "SOLVED" })).total).toBe(1);
    await reportProblem(report, "1"); // a new one can follow
  });

  it("a wrong payback changes only when an admin agrees, and the first amount is kept", async () => {
    const { w, c, a, loan, pledge, paid } = await lent(500);
    await recordPledgePayback(w.partner, (await pledge(a.ref)).id, {
      amountLe: "400",
      reference: "R-1",
    });
    const payback = await prisma.pledgePayback.findFirstOrThrow();
    const ask = (amountLe: string, who = w.partner) =>
      askCorrection(who, payback.id, { amountLe, reason: "Typed the wrong amount" });
    await expect(ask("40", w.admin)).rejects.toThrow();
    const other = await makeOrgWithMember("CROWDFUND_PARTNER", "FUNDING_PARTNER");
    await expect(ask("40", other.actor)).rejects.toThrow(/not found/);
    await expect(ask("400")).rejects.toThrow(/already recorded/);
    await expect(ask("421")).rejects.toThrow(/Only Le 20 is left/);
    await ask("40");
    await expect(ask("50")).rejects.toThrow(/already waiting/);
    expect(await paid()).toEqual(["400.00", "0.00"]); // nothing before the decision
    const waiting = async () => (await listProblems(w.admin, {})).corrections[0]!.id;
    const first = await waiting();
    await expect(decideCorrection(w.partner, first, { approve: true })).rejects.toThrow();
    await expect(decideCorrection(w.admin, first, { approve: false })).rejects.toThrow();
    await decideCorrection(w.admin, first, { approve: false, note: "Show me the receipt" });
    expect(await paid()).toEqual(["400.00", "0.00"]);
    // Also after closing: that is when mistakes come out.
    await finishCampaign(w.partner, c.id, "600.00");
    await ask("40");
    const second = await waiting();
    await decideCorrection(w.admin, second, { approve: true });
    await expect(decideCorrection(w.admin, second, { approve: true })).rejects.toThrow(/decided/);
    expect(await pledge(a.ref)).toMatchObject({ status: "CONFIRMED" });
    expect(await paid()).toEqual(["40.00", "0.00"]);
    const mine = await checkPledge({ code: a.ref, contact: "fatu@example.com" }, "1");
    expect(mine.paybacks).toMatchObject([{ amountLe: "40.00", firstLe: "400.00" }]);
    const detail = await pledgeDetail(w.partner, a.ref);
    expect(detail.paybacks[0]!.corrections.map((x) => x.status)).toEqual(["DECLINED", "APPROVED"]);
    await expect(pledgeDetail(w.coopAdmin, a.ref)).rejects.toThrow();
    // Upwards it can't pass what the farmers repaid.
    await prisma.loan.update({ where: { id: loan.id }, data: { repaidLe: 100 } });
    await expect(ask("101")).rejects.toThrow(/Only Le 60 of it/);
  });

  it("keeps every payback as its own row that adds up", async () => {
    const { w, c, a, b, pledge } = await lent();
    await recordPledgePayback(w.partner, (await pledge(a.ref)).id, {
      amountLe: "10",
      reference: "R-1",
    });
    await w.send({ type: "pledge.repaid", pledgeRef: a.ref, amountLe: "20", partnerRef: "S-1" });
    const { seen } = await previewCampaignPayback(w.partner, c.id, "100");
    await recordCampaignPayback(w.partner, c.id, { amountLe: "100", reference: "ALL", seen });
    for (const p of [await pledge(a.ref), await pledge(b.ref)]) {
      const sum = await prisma.pledgePayback.aggregate({
        where: { pledgeId: p.id },
        _sum: { amountLe: true },
      });
      expect(sum._sum.amountLe!.toFixed(2)).toBe(p.repaidLe.toFixed(2));
    }
    expect((await prisma.pledgePayback.findMany()).map((x) => x.source).sort()).toEqual([
      "PARTNER_STAFF",
      "PARTNER_STAFF",
      "PARTNER_STAFF",
      "PARTNER_SYSTEM",
    ]);
  });
});
