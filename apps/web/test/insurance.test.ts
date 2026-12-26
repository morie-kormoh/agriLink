import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Prisma, prisma } from "@agrilink/db";
import type { Actor } from "@agrilink/validation/permissions";
import { POST as feedRoute } from "@/app/api/webhooks/insurance/[orgId]/route";
import { setPin } from "@/server/auth/pin";
import { directChannelApi } from "@/server/channel/ussd";
import { saveDealerItem, saveDealerProfile, setDealerVerified } from "@/server/credit/dealers";
import { applyForLoan, approveLoan, cancelLoan, declineLoan } from "@/server/credit/loans";
import { saveLoanProduct } from "@/server/credit/products";
import { expireVouchers, redeemVoucher, requestRedemptionOtp } from "@/server/credit/vouchers";
import { registerFarmer } from "@/server/farmers/service";
import { updateInstitution } from "@/server/finance/common";
import {
  insurancePolicies,
  saveInsuranceProduct,
  setInsuranceProductActive,
} from "@/server/insurance/products";
import { payClaims, previewReadings, recordReadings } from "@/server/insurance/claims";
import {
  cancelPolicy,
  enrolPolicy,
  loanCoverOffers,
  myInsurance,
  runPolicyJob,
} from "@/server/insurance/policies";
import { newWebhookSecret, savePartnerProfile, signPartnerBody } from "@/server/partners/service";
import { computeScore } from "@/server/passport/service";
import { mockAdapter } from "@/server/payments/adapters";
import { applyCollectionResult } from "@/server/payments/collections";
import { smsOutbox } from "@/server/sms";
import { approveBatch, submitBatch } from "@/server/trade/batches";
import { recordPurchase } from "@/server/trade/purchases";
import { setPrice } from "@/server/trade/settings";
import {
  type Ref,
  addMember,
  ensureReference,
  farmerInput,
  makeOrgWithMember,
  resetDb,
} from "./helpers";

const PIN = "2580";
const DAY = 86_400_000;
let ref: Ref;
beforeAll(async () => {
  ref = await ensureReference();
});
beforeEach(async () => {
  await resetDb();
  mockAdapter().reset();
});
afterAll(() => prisma.$disconnect());

/** Cover: the 4 whole months after next month's first day. `later` is after the first of them. */
const now = new Date();
const month = (n: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + n, 1));
const coverFrom = month(2);
const coverTo = new Date(month(6).getTime() - DAY);
const period = (n: number) => month(n).toISOString().slice(0, 7);
const later = month(5);

async function world() {
  const { actor: admin } = await makeOrgWithMember("PLATFORM", "SUPER_ADMIN");
  const { org: coop, actor: coopAdmin } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
  const { actor: staff } = await addMember(coop.id, "COOP_STAFF");
  const farmers: { id: string; phone: string; actor: Actor }[] = [];
  for (const name of ["Aminata Sesay", "Mohamed Turay"]) {
    const { farmer } = await registerFarmer(staff, farmerInput(ref, { fullName: name }));
    const row = await prisma.farmer.findUniqueOrThrow({ where: { id: farmer.id } });
    await setPin(row.userId!, PIN);
    farmers.push({
      id: row.id,
      phone: row.phone,
      actor: { userId: row.userId!, role: "FARMER", orgId: null, farmerId: row.id },
    });
  }
  await setPrice(coopAdmin, { cropId: ref.cropId, priceLe: "4.00" });
  const { org: insurer, actor: insurerActor } = await makeOrgWithMember("INSURER", "INSURER");
  await savePartnerProfile(admin, insurer.id, {
    licenceNo: "INS-1",
    licenceChecked: true,
    fundingProvider: "ORANGE_MONEY",
    fundingAccount: "+23276222000",
  });
  const product = await saveInsuranceProduct(admin, productInput(insurer.id));
  await setInsuranceProductActive(admin, product.id, true);
  return { admin, coop, coopAdmin, staff, farmers, f: farmers[0]!, insurer, insurerActor, product };
}
type World = Awaited<ReturnType<typeof world>>;

const productInput = (insurerOrgId: string, over: object = {}) => ({
  insurerOrgId,
  name: "Rice Rain Cover",
  type: "WEATHER_INDEX" as const,
  districtIds: [ref.districtId],
  premiumPct: 8,
  sumInsuredRule: "FIXED" as const,
  fixedSumLe: "1500",
  triggerSpec: {
    metric: "RAINFALL_MM" as const,
    direction: "BELOW" as const,
    tiers: [
      { threshold: 100, payoutPct: 60 },
      { threshold: 50, payoutPct: 100 },
    ],
  },
  enrolBy: month(1),
  coverFrom,
  coverTo,
  ...over,
});

async function sell(w: World, farmerId: string, quantity = 1000) {
  const r = await recordPurchase(w.staff, { farmerId, cropId: ref.cropId, quantity });
  await submitBatch(w.staff, r.purchase.batchId);
  await approveBatch(w.coopAdmin, r.purchase.batchId);
  return prisma.payment.findFirstOrThrow({
    where: { purchaseId: r.purchase.id },
    include: { splits: true },
  });
}
const reading = (w: World, value: number, p = period(3)) => ({
  productId: w.product.id,
  district: "BOM",
  period: p,
  value,
});
const upload = (w: World, rows: ReturnType<typeof reading>[], at = later) =>
  recordReadings(
    { orgId: w.insurer.id, actor: w.insurerActor, source: "INSURER_UPLOAD" },
    rows,
    at,
  );
const lastSms = (phone: string) =>
  smsOutbox()
    .filter((m) => m.to === phone)
    .at(-1)?.body ?? "";

describe("products and licences", () => {
  it("sells nothing for an insurer without a checked licence", async () => {
    const w = await world();
    expect((await myInsurance(w.f.actor)).offers).toHaveLength(1);
    await savePartnerProfile(w.admin, w.insurer.id, { licenceNo: "INS-1", licenceChecked: false });
    expect((await myInsurance(w.f.actor)).offers).toHaveLength(0);
    await expect(enrolPolicy(w.f.actor, { productId: w.product.id, pin: PIN })).rejects.toThrow();
    await setInsuranceProductActive(w.admin, w.product.id, false);
    await expect(setInsuranceProductActive(w.admin, w.product.id, true)).rejects.toThrow(/licence/);
  });

  it("only SaloneFarm sets up products, and agreed terms can't change", async () => {
    const w = await world();
    await expect(
      saveInsuranceProduct(w.insurerActor, productInput(w.insurer.id)),
    ).rejects.toThrow();
    await enrolPolicy(w.f.actor, { productId: w.product.id, pin: PIN });
    await expect(
      saveInsuranceProduct(w.admin, productInput(w.insurer.id), w.product.id),
    ).rejects.toThrow(/already agreed/);
    await expect(
      saveInsuranceProduct(w.admin, productInput(w.insurer.id, { enrolBy: month(3) })),
    ).rejects.toThrow();
  });
});

describe("cover bought on its own", () => {
  it("needs the farmer's PIN and starts only when the premium is fully paid", async () => {
    const w = await world();
    await expect(enrolPolicy(w.f.actor, { productId: w.product.id, pin: "9999" })).rejects.toThrow(
      /Wrong PIN/,
    );
    expect(await prisma.policy.count()).toBe(0);
    const p = await enrolPolicy(w.f.actor, { productId: w.product.id, pin: PIN });
    expect(p.premiumLe.toFixed(2)).toBe("120.00");
    expect(p.status).toBe("QUOTED");
    await expect(enrolPolicy(w.f.actor, { productId: w.product.id, pin: PIN })).rejects.toThrow(
      /already have/,
    );

    // 50 kg = Le 200: at most 30% goes to the premium.
    const first = await sell(w, w.f.id, 50);
    const split = first.splits.find((s) => s.type === "INSURANCE_PREMIUM")!;
    expect(split.amountLe.toFixed(2)).toBe("60.00");
    expect((await prisma.policy.findUniqueOrThrow({ where: { id: p.id } })).status).toBe("QUOTED");
    await sell(w, w.f.id, 1000);
    const active = await prisma.policy.findUniqueOrThrow({ where: { id: p.id } });
    expect(active).toMatchObject({ status: "ACTIVE" });
    expect(active.premiumPaidLe.toFixed(2)).toBe("120.00");
    expect(smsOutbox().some((m) => m.to === w.f.phone && /you are covered by/.test(m.body))).toBe(
      true,
    );
    // Paid straight to the insurer, and nothing more is taken from later sales.
    const inst = await prisma.providerInstruction.findFirstOrThrow({
      where: { splitId: split.id },
    });
    expect(inst.toAccount).toBe("+23276222000");
    expect((await sell(w, w.f.id)).splits.some((s) => s.type === "INSURANCE_PREMIUM")).toBe(false);
    expect((await insurancePolicies(w.insurerActor))[0]).toMatchObject({
      matches: true,
      ledgerLe: "120.00",
    });
  });

  it("lapses and sends the money back when it was not fully paid in time", async () => {
    const w = await world();
    const p = await enrolPolicy(w.f.actor, { productId: w.product.id, pin: PIN });
    await sell(w, w.f.id, 50);
    expect(await runPolicyJob(new Date())).toMatchObject({ lapsed: 0, refunds: 0 });
    expect(await runPolicyJob(month(1))).toMatchObject({ lapsed: 1, refunds: 1 });
    expect(await runPolicyJob(month(1))).toMatchObject({ lapsed: 0, refunds: 0 });
    const refund = await prisma.payment.findFirstOrThrow({ where: { type: "PREMIUM_REFUND" } });
    expect(refund).toMatchObject({ status: "SUCCESS", payerOrgId: w.insurer.id, farmerId: w.f.id });
    expect(refund.grossLe.toFixed(2)).toBe("60.00");
    expect(lastSms(w.f.phone)).toMatch(/Le 60 of your premium for POL-000001 was sent back/);
    expect((await insurancePolicies(w.insurerActor))[0]).toMatchObject({
      matches: true,
      ledgerLe: "0.00",
      status: "LAPSED",
    });
    // No cover: no payout.
    await upload(w, [reading(w, 10)]);
    expect(await prisma.claim.count({ where: { policyId: p.id } })).toBe(0);
  });

  it("can be cancelled before it starts, not after", async () => {
    const w = await world();
    const p = await enrolPolicy(w.f.actor, { productId: w.product.id, pin: PIN });
    await expect(cancelPolicy(w.farmers[1]!.actor, p.id, { pin: PIN })).rejects.toThrow(
      /not found/,
    );
    await sell(w, w.f.id, 50);
    await cancelPolicy(w.f.actor, p.id, { pin: PIN });
    expect(
      await prisma.payment.count({ where: { type: "PREMIUM_REFUND", status: "SUCCESS" } }),
    ).toBe(1);
    const again = await enrolPolicy(w.f.actor, { productId: w.product.id, pin: PIN });
    await sell(w, w.f.id);
    await expect(cancelPolicy(w.f.actor, again.id, { pin: PIN })).rejects.toThrow(/started/);
  });
});

describe("other ways to buy and pay", () => {
  it("works the same on USSD, with the full terms", async () => {
    const w = await world();
    const ctx = { phone: w.f.phone, role: "FARMER" as const, locale: "en" as const };
    const { offers } = await directChannelApi.call("insurance", ctx, {});
    expect(offers).toHaveLength(1);
    expect(offers[0]!.terms.join(" ")).toContain("Nobody inspects your farm");
    const productId = offers[0]!.id;
    await expect(
      directChannelApi.call("buyInsurance", ctx, { productId, pin: "9999" }),
    ).rejects.toThrow();
    await directChannelApi.call("buyInsurance", ctx, { productId, pin: PIN });
    expect(await prisma.policy.findFirstOrThrow()).toMatchObject({ acceptedVia: "USSD" });
    const after = await directChannelApi.call("insurance", ctx, {});
    expect(after.offers).toHaveLength(0);
    expect(after.covers[0]).toMatchObject({ maxLe: "1500.00", owed: { leftLe: "120.00" } });
  });

  it("applies a pay link once, and sends back what a sale already paid", async () => {
    const w = await world();
    const p = await enrolPolicy(w.f.actor, { productId: w.product.id, pin: PIN });
    const account = await prisma.orgPaymentAccount.create({
      data: {
        orgId: w.insurer.id,
        environment: "SANDBOX",
        publicKey: "pk_test_ins",
        secretKeyEnc: "x",
        walletNumber: "TP-INS-1",
        label: "Test",
        createdById: w.insurerActor.userId,
      },
    });
    await prisma.collection.create({
      data: {
        ref: "COL-T1",
        purpose: "INSURANCE_PREMIUM",
        targetId: p.id,
        farmerId: w.f.id,
        payeeAccountId: account.id,
        amountLe: 120,
        idempotencyKey: "k1",
        createdById: w.f.actor.userId,
      },
    });
    await sell(w, w.f.id, 50); // Le 60 of the Le 120, while the link is open
    const paid = { status: "SUCCESS" as const, idempotencyKey: "k1", transactionId: "t1" };
    await Promise.all([1, 2].map(() => applyCollectionResult(paid as never)));
    const after = await prisma.policy.findUniqueOrThrow({ where: { id: p.id } });
    expect(after.status).toBe("ACTIVE");
    expect(after.premiumPaidLe.toFixed(2)).toBe("180.00");
    expect(after.refundedLe.toFixed(2)).toBe("60.00");
    expect(await prisma.collection.findFirstOrThrow()).toMatchObject({ lastError: null });
    expect((await insurancePolicies(w.insurerActor))[0]).toMatchObject({ matches: true });
  });
});

describe("payouts", () => {
  it("pays every covered farmer in the district once, up to the sum insured", async () => {
    const w = await world();
    for (const f of w.farmers) {
      await enrolPolicy(f.actor, { productId: w.product.id, pin: PIN });
      await sell(w, f.id);
    }
    const preview = await previewReadings(
      w.insurerActor,
      [reading(w, 80), { ...reading(w, 5), district: "KEN" }],
      later,
    );
    expect(preview[0]).toMatchObject({
      triggered: true,
      policies: 2,
      totalLe: "1800.00",
      error: null,
    });
    expect(preview[1]!.error).toMatch(/not sold in Kenema/);
    expect(await prisma.triggerEvent.count()).toBe(0);

    // The same reading sent three times at once pays once.
    const runs = await Promise.all([1, 2, 3].map(() => upload(w, [reading(w, 80)])));
    expect(runs.reduce((s, r) => s + r.recorded, 0)).toBe(1);
    await payClaims();
    const paid = await prisma.payment.findMany({ where: { type: "CLAIM_PAYOUT" } });
    expect(paid.map((p) => p.grossLe.toFixed(2))).toEqual(["900.00", "900.00"]);
    expect(await prisma.claim.count({ where: { status: "PAID" } })).toBe(2);
    for (const f of w.farmers)
      expect(lastSms(f.phone)).toMatch(/paid you Le 900 because of too little rain \(80 mm/);

    // The next month is worse, but only Le 600 of the Le 1,500 is left.
    await upload(w, [reading(w, 10, period(4))]);
    const claims = await prisma.claim.findMany({
      where: { policy: { farmerId: w.f.id } },
      orderBy: { ref: "asc" },
    });
    expect(claims.map((c) => c.amountLe.toFixed(2))).toEqual(["900.00", "600.00"]);
    expect(await prisma.policy.count({ where: { status: "CLAIMED" } })).toBe(2);
    await upload(w, [reading(w, 10, period(2))]);
    expect(await prisma.claim.count()).toBe(4);
  });

  it("refuses months that are not over, outside the cover, or of another insurer", async () => {
    const w = await world();
    await expect(upload(w, [reading(w, 10)], now)).rejects.toThrow(/not over/);
    await expect(upload(w, [reading(w, 10, period(1))])).rejects.toThrow(/outside the cover/);
    const other = await makeOrgWithMember("INSURER", "INSURER");
    await expect(
      recordReadings(
        { orgId: other.org.id, actor: other.actor, source: "INSURER_UPLOAD" },
        [reading(w, 10)],
        later,
      ),
    ).rejects.toThrow(/not found/);
    await expect(previewReadings(w.f.actor, [reading(w, 10)], later)).rejects.toThrow();
    expect(await prisma.triggerEvent.count()).toBe(0);
  });

  it("keeps the payout for a farmer without a wallet", async () => {
    const w = await world();
    await enrolPolicy(w.f.actor, { productId: w.product.id, pin: PIN });
    await sell(w, w.f.id);
    const wallet = await prisma.wallet.findFirstOrThrow({ where: { farmerId: w.f.id } });
    await prisma.wallet.delete({ where: { id: wallet.id } });
    expect(await upload(w, [reading(w, 80)])).toMatchObject({ claims: 1, waiting: 1, started: 0 });
    expect(lastSms(w.f.phone)).toMatch(/no mobile money number/);
    await prisma.wallet.create({ data: wallet });
    expect(await payClaims()).toMatchObject({ started: 1 });
    expect(await payClaims()).toMatchObject({ started: 0 });
    expect(await prisma.claim.count({ where: { status: "PAID" } })).toBe(1);
  });

  it("accepts a signed feed once and refuses a wrong signature", async () => {
    const w = await world();
    const secret = await newWebhookSecret(w.admin, w.insurer.id);
    const post = (key: string, body: object, age = 0) => {
      const raw = JSON.stringify(body);
      const ts = String(Math.floor(Date.now() / 1000) - age);
      return feedRoute(
        new Request("http://localhost/x", {
          method: "POST",
          body: raw,
          headers: {
            "x-agrilink-timestamp": ts,
            "x-agrilink-signature": signPartnerBody(key, ts, raw),
          },
        }),
        { params: Promise.resolve({ orgId: w.insurer.id }) },
      );
    };
    // A product whose first covered month is already over.
    const past = await prisma.insuranceProduct.update({
      where: { id: w.product.id },
      data: {
        enrolBy: month(-3),
        coverFrom: month(-3),
        coverTo: new Date(month(0).getTime() - DAY),
      },
    });
    const body = {
      eventId: "e1",
      readings: [{ productId: past.id, district: "BOM", period: period(-2), value: 20 }],
    };
    expect((await post("wrong", body)).status).toBe(401);
    expect((await post(secret, body, 600)).status).toBe(401);
    expect(await (await post(secret, body)).json()).toMatchObject({
      duplicate: false,
      result: { recorded: 1 },
    });
    expect(await (await post(secret, body)).json()).toMatchObject({ duplicate: true });
    expect(await prisma.triggerEvent.count()).toBe(1);
  });
});

describe("cover with a loan", () => {
  async function loanWorld() {
    const w = await world();
    const { org: bank, actor: lender } = await makeOrgWithMember("LENDER", "LENDER_ADMIN");
    await updateInstitution(lender, {
      approvalThresholdLe: "5000",
      fundingProvider: "ORANGE_MONEY",
      fundingAccount: "+23276111000",
      collectionAccount: "+23276111001",
    });
    const { actor: dealer } = await makeOrgWithMember("AGRO_DEALER", "AGRO_DEALER");
    const d = await saveDealerProfile(dealer, {
      districtId: ref.districtId,
      payoutMsisdn: "076555001",
      payoutProvider: "ORANGE_MONEY",
    });
    await setDealerVerified(w.admin, d.id, true);
    const item = await saveDealerItem(dealer, {
      name: "NPK 50kg",
      category: "FERTILISER",
      unitPriceLe: "200",
    });
    const loanProduct = await saveLoanProduct(lender, {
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
      allowedCategories: ["FERTILISER"],
    });
    const cover = await saveInsuranceProduct(
      w.admin,
      productInput(w.insurer.id, {
        name: "Loan Rain Cover",
        sumInsuredRule: "LOAN_AMOUNT",
        fixedSumLe: null,
        premiumPct: 10,
        bundleWithLoanProductIds: [loanProduct.id],
      }),
    );
    await setInsuranceProductActive(w.admin, cover.id, true);
    await sell(w, w.f.id, 2000);
    await computeScore(w.f.id, { notify: false });
    const apply = (insuranceProductId?: string) =>
      applyForLoan(w.f.actor, {
        productId: loanProduct.id,
        amountLe: "400",
        pin: PIN,
        insuranceProductId,
      });
    const redeem = async (loanId: string, qty = 1) => {
      const { code } = await prisma.inputVoucher.findFirstOrThrow({ where: { loanId } });
      const items = [{ itemId: item.id, qty }];
      await requestRedemptionOtp(dealer, { code, items });
      const otp = /this code: (\d+)/.exec(lastSms(w.f.phone))![1]!;
      return redeemVoucher(dealer, { code, items, otp });
    };
    const loan = (id: string) =>
      prisma.loan.findUniqueOrThrow({ where: { id }, include: { policy: true } });
    return { ...w, bank, lender, loanProduct, cover, apply, redeem, loan };
  }

  it("is only added when the farmer asks for it", async () => {
    const w = await loanWorld();
    const offers = await loanCoverOffers(w.f.id, w.loanProduct.id, "400");
    expect(offers).toMatchObject([
      { productId: w.cover.id, premiumLe: "40.00", sumInsuredLe: "400.00" },
    ]);
    // Loan cover is not sold on its own.
    expect((await myInsurance(w.f.actor)).offers.map((o) => o.productId)).toEqual([w.product.id]);
    const plain = await w.apply();
    await approveLoan(w.lender, plain.id);
    await w.redeem(plain.id);
    expect(await w.loan(plain.id)).toMatchObject({ policy: null });
    expect((await w.loan(plain.id)).totalDueLe!.toFixed(2)).toBe("220.00");
    expect(await prisma.payment.count({ where: { type: "INSURANCE_PREMIUM" } })).toBe(0);
  });

  it("is paid by the lender at the first voucher use and added to the loan once", async () => {
    const w = await loanWorld();
    const l = await w.apply(w.cover.id);
    await approveLoan(w.lender, l.id);
    const before = await w.loan(l.id);
    expect(before.policy!.status).toBe("QUOTED");
    expect(before.totalDueLe!.toFixed(2)).toBe("0.00");
    await w.redeem(l.id);
    const after = await w.loan(l.id);
    expect(after.policy!.status).toBe("ACTIVE");
    expect(after.premiumLe.toFixed(2)).toBe("40.00");
    expect(after.totalDueLe!.toFixed(2)).toBe("260.00"); // 200 + 10% + 40, no fee on the premium
    await w.redeem(l.id);
    expect((await w.loan(l.id)).totalDueLe!.toFixed(2)).toBe("480.00");
    const premium = await prisma.payment.findMany({ where: { type: "INSURANCE_PREMIUM" } });
    expect(premium).toHaveLength(1);
    expect(premium[0]!.payerOrgId).toBe(w.bank.id);
    await sell(w, w.f.id);
    expect(await w.loan(l.id)).toMatchObject({ status: "REPAID" });
  });

  it("costs nothing when the loan is declined, cancelled or never used", async () => {
    const w = await loanWorld();
    const a = await w.apply(w.cover.id);
    await declineLoan(w.lender, a.id, { reason: "Test" });
    const b = await w.apply(w.cover.id);
    await approveLoan(w.lender, b.id);
    await cancelLoan(w.f.actor, b.id, { pin: PIN });
    const c = await w.apply(w.cover.id);
    await approveLoan(w.lender, c.id);
    await expireVouchers(new Date(Date.now() + 100 * DAY));
    for (const id of [a.id, b.id, c.id])
      expect((await w.loan(id)).policy!.status).toBe("CANCELLED");
    expect(await prisma.payment.count({ where: { type: "INSURANCE_PREMIUM" } })).toBe(0);
  });

  it("does not start or cost anything when the voucher is first used too late", async () => {
    const w = await loanWorld();
    const l = await w.apply(w.cover.id);
    await approveLoan(w.lender, l.id);
    await prisma.insuranceProduct.update({
      where: { id: w.cover.id },
      data: { enrolBy: new Date(Date.now() - 1000) },
    });
    await w.redeem(l.id);
    const after = await w.loan(l.id);
    expect(after.policy!.status).toBe("LAPSED");
    expect(after.totalDueLe!.toFixed(2)).toBe("220.00");
    expect(smsOutbox().some((m) => /did not start/.test(m.body) && m.to === w.f.phone)).toBe(true);
  });

  it("must stay affordable together with the loan", async () => {
    const w = await loanWorld();
    await prisma.insuranceProduct.update({
      where: { id: w.cover.id },
      data: { premiumPct: new Prisma.Decimal(50) },
    });
    await prisma.loanProduct.update({
      where: { id: w.loanProduct.id },
      data: { maxDebtToIncomePct: new Prisma.Decimal(6) },
    });
    await expect(w.apply(w.cover.id)).rejects.toThrow(/too big to repay/);
    expect((await w.apply()).status).toBe("APPLIED");
  });
});
