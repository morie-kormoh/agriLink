import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import { prisma } from "@agrilink/db";
import { handleUssd } from "@agrilink/ussd-menu";
import { signRequest } from "@agrilink/ussd-menu/sign";
import type { Actor } from "@agrilink/validation/permissions";
import { POST as inboundRoute } from "@/app/api/webhooks/sms/inbound/route";
import { POST as ussdRoute } from "@/app/api/internal/ussd/[action]/route";
import { setPin } from "@/server/auth/pin";
import { handleInboundSms } from "@/server/channel/inbound";
import {
  closeUssdSessions,
  dbSessionStore,
  saveUssdLog,
  searchUssdSessions,
} from "@/server/channel/sessions";
import { directChannelApi } from "@/server/channel/ussd";
import { saveDealerItem, saveDealerProfile, setDealerVerified } from "@/server/credit/dealers";
import { approveLoan, makeOffer } from "@/server/credit/loans";
import { saveLoanProduct } from "@/server/credit/products";
import { env } from "@/server/env";
import { registerFarmer } from "@/server/farmers/service";
import { updateInstitution } from "@/server/finance/common";
import { requestConsent } from "@/server/passport/consent";
import { mockAdapter } from "@/server/payments/adapters";
import { createSavingsProduct, openHarvestLock } from "@/server/savings/service";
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
  nextPhone,
  resetDb,
} from "./helpers";

const PIN = "2580";
const admin: Actor = { userId: "admin", role: "SUPER_ADMIN", orgId: null };
let ref: Ref;
beforeAll(async () => {
  ref = await ensureReference();
});
beforeEach(async () => {
  await resetDb();
  mockAdapter().reset();
});
afterAll(() => prisma.$disconnect());

/** A phone that dials: the real menus, services and session table. */
function phone(number: string) {
  let sessionId = "";
  let text = "";
  const faults: unknown[] = [];
  const send = async () => {
    const { reply, log } = await handleUssd(
      {
        api: directChannelApi,
        store: dbSessionStore,
        secret: "test",
        onError: (e) => faults.push(e),
      },
      { sessionId, phone: number, text },
    );
    if (log) await saveUssdLog(log);
    expect(faults).toEqual([]);
    expect(reply.length).toBeLessThanOrEqual(164);
    return reply;
  };
  return {
    dial() {
      sessionId = crypto.randomUUID();
      text = "";
      return send();
    },
    async press(...keys: string[]) {
      let reply = "";
      for (const k of keys) {
        text = text ? `${text}*${k}` : k;
        reply = await send();
      }
      return reply;
    },
    log: () => prisma.ussdSessionLog.findUniqueOrThrow({ where: { sessionId } }),
  };
}

const lastSms = (to: string) =>
  smsOutbox()
    .filter((m) => m.to === to)
    .at(-1)?.body ?? "";

async function world() {
  const { org: coop, actor: coopAdmin } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
  const { actor: staff } = await addMember(coop.id, "COOP_STAFF");
  const reg = await registerFarmer(staff, farmerInput(ref));
  const f = await prisma.farmer.findUniqueOrThrow({ where: { id: reg.farmer.id } });
  await setPin(f.userId!, PIN);
  await setPrice(coopAdmin, { cropId: ref.cropId, priceLe: "4.00" });
  const sell = async (quantity = 1000) => {
    const r = await recordPurchase(staff, { farmerId: f.id, cropId: ref.cropId, quantity });
    await submitBatch(staff, r.purchase.batchId);
    await approveBatch(coopAdmin, r.purchase.batchId);
    return r.purchase;
  };
  const farmer: Actor = { userId: f.userId!, role: "FARMER", orgId: null, farmerId: f.id };
  return { coop, coopAdmin, staff, farmer, f, sell };
}

async function lender() {
  const { org: bank, actor: lenderAdmin } = await makeOrgWithMember("LENDER", "LENDER_ADMIN");
  const { actor: officer } = await addMember(bank.id, "LENDER_OFFICER");
  await updateInstitution(lenderAdmin, {
    approvalThresholdLe: "800",
    fundingProvider: "ORANGE_MONEY",
    fundingAccount: "+23276111000",
    collectionAccount: "+23276111001",
    savingsAccount: "+23276111002",
  });
  return { bank, lenderAdmin, officer };
}

describe("USSD for farmers", () => {
  it("first dial: language, PIN, menu; records and season without the app", async () => {
    const { org } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
    const { actor: staff } = await addMember(org.id, "COOP_STAFF");
    const reg = await registerFarmer(staff, farmerInput(ref));
    const farmer = await prisma.farmer.findUniqueOrThrow({ where: { id: reg.farmer.id } });
    const p = phone(farmer.phone);
    expect(await p.dial()).toContain("2 Krio");
    expect(await p.press("2", "7391", "7391")).toContain("Mi Moni");
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: farmer.phone } });
    expect(user).toMatchObject({ locale: "kri" });
    expect(user.pinHash).toBeTruthy();

    expect(await p.press("4", "1", "2", "1,500")).toMatch(/^END I don sev/);
    expect(await p.dial()).toContain("Mi Moni");
    expect(await p.press("4", "2", "1", "120")).toMatch(/^END/);
    const records = await prisma.farmRecord.findMany({ where: { farmerId: farmer.id } });
    expect(records).toHaveLength(2);
    expect(records.every((r) => r.source === "USSD" && r.verification === "SELF_REPORTED")).toBe(
      true,
    );
    expect(JSON.stringify(await prisma.ussdSessionLog.findMany())).not.toContain("7391");
    expect(JSON.stringify(await prisma.ussdSessionState.findMany())).not.toContain("7391");
  });

  it("checkpoint: balance → consent → loan → voucher by SMS", async () => {
    const w = await world();
    const l = await lender();
    await w.sell();
    const product = await saveLoanProduct(l.lenderAdmin, {
      name: "Rice fertiliser loan",
      minAmountLe: "500",
      firstCycleMaxLe: "1000",
      maxAmountLe: "3000",
      flatFeePct: 10,
      minBand: "BUILDING",
      maxDebtToIncomePct: 40,
      maxRepaymentPctPerSale: 50,
      allowedCategories: ["FERTILISER", "SEED"],
    });
    const request = await requestConsent(l.officer, {
      farmer: w.f.agrilinkId,
      scope: "PASSPORT_SUMMARY",
      purpose: "offer an input loan",
      durationMonths: 12,
    });

    const p = phone(w.f.phone);
    await p.dial();
    const balance = await p.press("1", "1", PIN);
    expect(balance).toContain("Received in total: Le 4,000");
    expect((await p.log()).stepCount).toBe(3);

    await p.dial();
    expect(await p.press("5", PIN)).toMatch(/score: \d+ of 100[\s\S]*Requests \(1\)/);
    expect(await p.press("1", "1")).toContain("offer an input loan");
    expect(await p.press("1", "9999")).toMatch(/^CON Wrong PIN/);
    expect(await p.press(PIN)).toMatch(/^END .*can see your data now/);
    expect(
      await prisma.consentRequest.findUniqueOrThrow({ where: { id: request.request.id } }),
    ).toMatchObject({ status: "GRANTED", channel: "USSD" });

    const offer = await makeOffer(l.officer, {
      farmerId: w.f.id,
      productId: product.id,
      amountLe: "600",
    });
    await p.dial();
    expect(await p.press("3", "1", PIN)).toContain("Le 600");
    let page = await p.press("1");
    let terms = page;
    while (page.includes("98 More")) {
      page = await p.press("98");
      terms += page;
    }
    expect(terms).toContain("Total to repay: Le 660");
    expect(await p.press("1")).toContain("repay Le 660. Enter your PIN");
    expect(await p.press(PIN)).toMatch(/^END You accepted loan/);
    expect(await prisma.loan.findUniqueOrThrow({ where: { id: offer.id } })).toMatchObject({
      status: "ACCEPTED",
      acceptedVia: "USSD",
    });
    await approveLoan(l.lenderAdmin, offer.id);
    expect(lastSms(w.f.phone)).toContain("voucher");

    // The voucher can be read again, and sent again.
    await p.dial();
    const screen = await p.press("3", "4", PIN);
    const code = /[0-9A-Z]{4}-[0-9A-Z]{4}/.exec(screen)![0];
    const before = smsOutbox().length;
    expect(await p.press("1")).toMatch(/^END We sent it/);
    expect(smsOutbox()).toHaveLength(before + 1);
    expect(lastSms(w.f.phone)).toContain(code);

    // The dealer redeems it from a simple phone too.
    const { user, actor: dealer } = await makeOrgWithMember("AGRO_DEALER", "AGRO_DEALER");
    const { actor: platform } = await makeOrgWithMember("PLATFORM", "SUPER_ADMIN");
    const d = await saveDealerProfile(dealer, {
      districtId: ref.districtId,
      payoutMsisdn: "076222333",
      payoutProvider: "ORANGE_MONEY",
    });
    await setDealerVerified(platform, d.id, true);
    await saveDealerItem(dealer, {
      name: "NPK 50kg",
      category: "FERTILISER",
      unitPriceLe: "350",
    });
    await setPin(user.id, "7391");
    const q = phone(user.phone);
    await q.dial();
    expect(await q.press("1", "AAAA1111")).toMatch(/^CON That voucher code is not valid/);
    expect(await q.press(code.toLowerCase())).toContain("Le 600 left");
    expect(await q.press("1", "1")).toContain("Total Le 350");
    const otp = /code: (\d{6})/.exec(lastSms(w.f.phone))![1]!;
    expect(await q.press(otp)).toMatch(/^END Done: Le 350, ref RDM-/);
    expect(JSON.stringify(await q.log())).not.toContain(otp);
    await q.dial();
    expect(await q.press("2", "7391")).toContain("Today: 1 vouchers, Le 350");
  });

  it("savings: see, change the share, withdraw early with the fee shown first", async () => {
    const w = await world();
    const l = await lender();
    const lock = await createSavingsProduct(l.lenderAdmin, {
      name: "Harvest Lock",
      type: "HARVEST_LOCK",
      defaultPct: 15,
      minPct: 5,
      maxPct: 40,
      releaseRule: "SEASON_START",
      releaseMonthDay: "04-01",
      earlyWithdrawalAllowed: true,
      earlyWithdrawalFeePct: 5,
    });
    await openHarvestLock(w.farmer, w.f.id, { productId: lock.id, pct: 15, pin: PIN });
    await w.sell();
    const p = phone(w.f.phone);
    await p.dial();
    expect(await p.press("2", "1", PIN)).toContain("Harvest Lock: Le 600, saves 15%");
    expect(await p.press("0", "2", "1", "90")).toMatch(/^CON Type a number/);
    expect(await p.press("20", PIN)).toMatch(/^END Done. 20%/);
    await p.dial();
    expect(await p.press("2", "4", PIN, "1", "200")).toContain("Fee Le 10. You get Le 190");
    expect(await p.press(PIN)).toMatch(/^END Done. Le 190/);
    expect(await prisma.payment.count({ where: { type: "SAVINGS_RELEASE" } })).toBe(1);
  });

  it("changes a PIN only after the current one", async () => {
    const w = await world();
    const p = phone(w.f.phone);
    await p.dial();
    expect(await p.press("6", PIN, "1", PIN, "7391", "7391")).toMatch(/^END Your new PIN/);
    expect(lastSms(w.f.phone)).toContain("PIN was changed");
    // Straight to the API without checking the PIN first: refused.
    const ctx = { phone: w.f.phone, role: "FARMER", locale: "en" } as const;
    await expect(directChannelApi.call("setPin", ctx, { pin: "8642" })).rejects.toThrow(
      /current PIN/,
    );
  });

  it("three wrong PINs lock the account", async () => {
    const w = await world();
    const p = phone(w.f.phone);
    await p.dial();
    expect(await p.press("1", "1", "1111", "1112")).toContain("1 tries left");
    expect(await p.press("1113")).toMatch(/^END Your PIN is locked/);
  });

  it("a role can't be borrowed", async () => {
    const w = await world();
    const ctx = { phone: w.f.phone, role: "AGRO_DEALER", locale: "en" } as const;
    await expect(directChannelApi.call("redemptions", ctx, {})).rejects.toThrow(/permission/);
    const stranger = { phone: nextPhone(), role: "FARMER", locale: "en" } as const;
    await expect(directChannelApi.call("balance", stranger, {})).rejects.toThrow(/register/);
  });
});

describe("registering by USSD", () => {
  it("a new person registers themself; an agent registers a farmer", async () => {
    const number = nextPhone();
    const p = phone(number);
    await p.dial();
    await p.press("1", "1", "1", "Mariama Kamara", "1");
    const end = await p.press("1", "1", "Makarie", "1", "2.5");
    expect(end).toMatch(/^END Registered. SaloneFarm ID: AP-/);
    const f = await prisma.farmer.findFirstOrThrow({ where: { phone: number } });
    expect(f).toMatchObject({ registeredVia: "USSD", cooperativeId: null, status: "ACTIVE" });
    expect(await p.dial()).toContain("2 Krio"); // now chooses a PIN

    const { org } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
    const { user } = await addMember(org.id, "AGENT");
    await setPin(user.id, "7391");
    const other = nextPhone();
    const a = phone(user.phone);
    await a.dial();
    const reg = await a.press("1", "1", other, "Sorie Conteh", "2", "1", "1", "Makeni", "1", "3");
    expect(reg).toMatch(/^END Sorie Conteh is registered/);
    expect(await prisma.farmer.findFirstOrThrow({ where: { phone: other } })).toMatchObject({
      registeredById: user.id,
      cooperativeId: org.id,
    });
    await a.dial();
    expect(await a.press("2", "7391", other)).toMatch(/Sorie Conteh[\s\S]*Status: Active/);
    await a.dial();
    // Someone else's farmer looks the same as nobody.
    expect(await a.press("2", "7391", number)).toMatch(/^CON Not found/);
  });
});

describe("SMS from phones", () => {
  it("confirms or disputes a purchase, and answers keywords in the person's language", async () => {
    const w = await world();
    await w.sell();
    const sms = (text: string, providerRef?: string) =>
      handleInboundSms({ from: w.f.phone, text, providerRef });
    expect(await sms("1", "m-1")).toMatchObject({ handledAs: "PURCHASE_ACK" });
    expect(await sms("1", "m-1")).toEqual({ handledAs: "DUPLICATE" });
    expect(await sms("1")).toMatchObject({ handledAs: "PURCHASE_ACK_FAILED" });

    expect(await sms("bal")).toEqual({ handledAs: "KEYWORD_BAL" });
    expect(lastSms(w.f.phone)).toContain("received Le 4,000 in total");
    await prisma.user.update({ where: { id: w.farmer.userId }, data: { locale: "kri" } });
    expect(await sms("Skɔ")).toEqual({ handledAs: "KEYWORD_SCORE" });
    expect(lastSms(w.f.phone)).toContain("yu sko na");
    expect(await sms("sev")).toEqual({ handledAs: "KEYWORD_SAVE" });
    expect(await sms("LOAN")).toEqual({ handledAs: "KEYWORD_LOAN" });
    expect(await sms("good morning")).toEqual({ handledAs: "UNKNOWN" });
    // Nothing about anyone for a number without a farmer account.
    const stranger = nextPhone();
    await handleInboundSms({ from: stranger, text: "BAL" });
    expect(lastSms(stranger)).toContain("SMS BAL (payments)");
  });

  it("the aggregator's webhook needs the secret and takes form posts", async () => {
    const w = await world();
    const post = (secret: string) =>
      inboundRoute(
        new Request("http://x/api/webhooks/sms/inbound", {
          method: "POST",
          headers: {
            "x-webhook-secret": secret,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: `from=${w.f.phone}&text=HELP&id=77`, // "+" arrives as a space
        }),
      );
    expect((await post("nope")).status).toBe(401);
    const ok = await post(process.env.SMS_WEBHOOK_SECRET!);
    expect(await ok.json()).toEqual({ handledAs: "KEYWORD_HELP" });
    expect(await prisma.inboundSms.findFirstOrThrow()).toMatchObject({
      from: w.f.phone,
      providerRef: "77",
    });
  });
});

describe("gateway API and session log", () => {
  it("needs the token and a fresh signature", async () => {
    const w = await world();
    const token = env().INTERNAL_API_TOKEN;
    const call = (over: { token?: string; time?: number; signed?: string } = {}) => {
      const path = "/api/internal/ussd/me";
      const body = JSON.stringify({ phone: w.f.phone, role: null, locale: "en", input: {} });
      const ts = String(over.time ?? Date.now());
      return ussdRoute(
        new Request(`http://x${path}`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${over.token ?? token}`,
            "x-agrilink-timestamp": ts,
            "x-agrilink-signature": signRequest(token, ts, path, over.signed ?? body),
          },
          body,
        }),
        { params: Promise.resolve({ action: "me" }) },
      );
    };
    const ok = await call();
    expect(await ok.json()).toMatchObject({ data: { registered: true, roles: ["FARMER"] } });
    expect((await call({ token: "wrong" })).status).toBe(401);
    expect((await call({ time: Date.now() - 10 * 60_000 })).status).toBe(401);
    expect((await call({ signed: "{}" })).status).toBe(401);
  });

  it("dropped sessions are closed and counted; only admins see the log", async () => {
    const w = await world();
    const p = phone(w.f.phone);
    await p.dial();
    await p.press("4", "1", "2", "50"); // completed
    await p.dial();
    await p.press("3"); // dropped
    await closeUssdSessions(new Date(Date.now() + 4 * 60_000));
    const r = await searchUssdSessions(admin, { phone: w.f.phone });
    expect(r.week).toMatchObject({ sessions: 2, completed: 1, timeouts: 1, completionPct: 50 });
    expect(r.week.droppedAt).toEqual([{ state: "LOANS", count: 1 }]);
    expect((await searchUssdSessions(admin, { outcome: "TIMEOUT" })).total).toBe(1);
    await expect(searchUssdSessions(w.coopAdmin)).rejects.toThrow();
  });

  it("50 people at once: 95% of answers within a second", async () => {
    const { org } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
    const { actor: staff } = await addMember(org.id, "COOP_STAFF");
    const numbers: string[] = [];
    for (let i = 0; i < 50; i++) {
      const number = nextPhone();
      await registerFarmer(
        staff,
        farmerInput(ref, { fullName: `Farmer Number${i}`, dateOfBirth: null, phone: number }),
      );
      numbers.push(number);
      await prisma.user.update({ where: { phone: number }, data: { pinHash: "set" } });
    }
    const times: number[] = [];
    await Promise.all(
      numbers.map(async (n) => {
        const p = phone(n);
        const timed = async (f: () => Promise<string>) => {
          const start = performance.now();
          expect(await f()).toMatch(/^CON/);
          times.push(performance.now() - start);
        };
        await timed(() => p.dial());
        for (const k of ["4", "2", "0", "00", "2"]) await timed(() => p.press(k));
      }),
    );
    times.sort((a, b) => a - b);
    const p95 = times[Math.floor(times.length * 0.95)]!;
    console.info(`p95 ${Math.round(p95)} ms`);
    expect(p95).toBeLessThan(1000);
  }, 60_000);
});
