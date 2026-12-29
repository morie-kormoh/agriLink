/**
 * A year of made-up activity for every module, so lists and analytics have something to show.
 * Called by `pnpm seed:demo` after the live demo data. Everything is written in one transaction (all or
 * nothing) and only once. Amounts follow the real rules: the same Smart Split, loan fee and cover terms
 * as the app, and every confirmed transfer has a balanced ledger journal.
 *
 * Aminata (AP-BOM-000001) is left alone: her story starts fresh with "Reset demo".
 */
import { createHash, randomUUID } from "node:crypto";
import { Prisma, type Tx, nextSequenceValue, prisma } from "@agrilink/db";
import type { MobileMoneyProvider, Role, OrgType } from "@agrilink/db";
import {
  type TriggerSpec,
  claimAmount,
  coverDisclosure,
  disclosure,
  evaluateTrigger,
  generateVoucherCode,
  loanCost,
  nextReleaseDate,
  rotatingRecipient,
} from "@agrilink/finance";
import { SMS_TEMPLATES, renderTemplate } from "@agrilink/i18n";
import { type WaterfallRule, computeWaterfall } from "@agrilink/payments";
import { currentSeason, formatLe } from "@agrilink/validation";

const MARK = "demo:history";
const DAY = 86_400_000;
const ADMIN_PHONE = "+23276000001";

/** Same numbers on every run (mulberry32). */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = random(20260412);
const chance = (p: number) => rnd() < p;
const between = (a: number, b: number) => a + rnd() * (b - a);
const int = (a: number, b: number) => Math.floor(between(a, b + 1));
const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
function weighted<T>(items: readonly (readonly [T, number])[]): T {
  let left = rnd() * items.reduce((s, i) => s + i[1], 0);
  for (const [v, w] of items) if ((left -= w) <= 0) return v;
  return items[items.length - 1]![0];
}
const plus = (d: Date, days: number) => new Date(d.getTime() + days * DAY);
const D = (v: Prisma.Decimal | string | number) => new Prisma.Decimal(v);
const zero = () => D(0);
const monthOf = (d: Date) => d.toISOString().slice(0, 7);

const FEMALE =
  "Aminata Fatmata Mariama Isatu Kadiatu Hawa Adama Mabinty Zainab Jeneba Kumba Musu Salamatu Yeabu Ramatu Christiana Finda Sia Memunatu Haja".split(
    " ",
  );
const MALE =
  "Mohamed Ibrahim Abdul Alusine Sorie Foday Sahr Momoh Lansana Osman Joseph Santigie Bockarie Abu Tamba Alhaji Saidu Patrick Brima Unisa".split(
    " ",
  );
const SURNAMES =
  "Kamara Sesay Koroma Conteh Bangura Turay Mansaray Kanu Jalloh Fofanah Kargbo Bah Lahai Massaquoi Musa Swaray Lebbie Fayia Marah Dumbuya".split(
    " ",
  );

/** Price per kg today and a usual sale in kg. */
const CROPS: Record<string, { price: number; kg: [number, number] }> = {
  RICE: { price: 4, kg: [250, 900] },
  GROUNDNUT: { price: 6.5, kg: [120, 450] },
  CASSAVA: { price: 1.8, kg: [400, 1500] },
  COCOA: { price: 28, kg: [40, 160] },
  COFFEE: { price: 18, kg: [40, 140] },
  OIL_PALM: { price: 5, kg: [200, 700] },
  MAIZE: { price: 3.5, kg: [200, 700] },
  VEGETABLES: { price: 7, kg: [80, 300] },
  PEPPER: { price: 15, kg: [40, 150] },
  SWEET_POTATO: { price: 2.2, kg: [300, 900] },
};
/** How much is sold in each month: most after the main harvest. */
const SALES_BY_MONTH = [1.2, 0.9, 0.8, 0.6, 0.5, 0.5, 0.6, 0.8, 1.1, 1.5, 1.6, 1.4];
const LOANS_BY_MONTH = [0.4, 0.5, 0.9, 1.4, 1.6, 1.5, 1, 0.5, 0.4, 0.4, 0.4, 0.3];

const AREAS = [
  {
    code: "BOM",
    coop: "Bombali Rice Farmers Cooperative",
    crops: ["RICE", "GROUNDNUT", "CASSAVA"],
    add: 35,
    lender: 0,
  },
  {
    code: "KEN",
    coop: "Kenema Cocoa Growers Cooperative",
    crops: ["COCOA", "COFFEE", "OIL_PALM"],
    add: 30,
    lender: 1,
  },
  {
    code: "TON",
    coop: "Tonkolili Women Growers Cooperative (demo)",
    crops: ["RICE", "GROUNDNUT", "PEPPER"],
    add: 38,
    lender: 0,
  },
  {
    code: "BOD",
    coop: "Bo Oil Palm Farmers Cooperative (demo)",
    crops: ["OIL_PALM", "CASSAVA", "RICE"],
    add: 32,
    lender: 1,
  },
  {
    code: "KOI",
    coop: "Koinadugu Vegetable Growers Cooperative (demo)",
    crops: ["VEGETABLES", "PEPPER", "MAIZE"],
    add: 25,
    lender: 1,
  },
  { code: "PLK", coop: null, crops: ["RICE", "SWEET_POTATO", "VEGETABLES"], add: 20, lender: 0 },
] as const;

/** What backers wrote, and how far each case is. */
const DEMO_PROBLEMS: ((now: Date) => Omit<Prisma.PledgeProblemCreateManyInput, "pledgeId">)[] = [
  (now) => ({
    reason: "PAYBACK_MISSING",
    message: "The page says I was paid, but nothing came to my Orange Money.",
    createdAt: new Date(+now - 2 * DAY),
  }),
  (now) => ({
    reason: "WRONG_AMOUNT",
    message: "I got less than the amount that is shown here.",
    status: "ANSWERED",
    answer: "Your provider took a fee. We sent the full amount.",
    answerReference: "DEMO-MM-4411",
    answeredAt: new Date(+now - DAY),
    createdAt: new Date(+now - 5 * DAY),
  }),
  (now) => ({
    reason: "OTHER",
    message: "I have a new phone number. Can you still pay me?",
    status: "SOLVED",
    answer: "Yes. We changed the number after checking your ID.",
    answeredAt: new Date(+now - 11 * DAY),
    resolution: "The partner now has your new number. Your code stays the same.",
    solvedAt: new Date(+now - 10 * DAY),
    createdAt: new Date(+now - 12 * DAY),
  }),
];

type Rows = {
  farmer: Prisma.FarmerCreateManyInput;
  user: Prisma.UserCreateManyInput;
  wallet: Prisma.WalletCreateManyInput;
  farmPlot: Prisma.FarmPlotCreateManyInput;
  cropCycle: Prisma.CropCycleCreateManyInput;
  collectionPoint: Prisma.CollectionPointCreateManyInput;
  priceList: Prisma.PriceListCreateManyInput;
  purchaseBatch: Prisma.PurchaseBatchCreateManyInput;
  purchase: Prisma.PurchaseCreateManyInput;
  payment: Prisma.PaymentCreateManyInput;
  paymentSplit: Prisma.PaymentSplitCreateManyInput;
  providerInstruction: Prisma.ProviderInstructionCreateManyInput;
  farmRecord: Prisma.FarmRecordCreateManyInput;
  seasonSummary: Prisma.SeasonSummaryCreateManyInput;
  savingsAccount: Prisma.SavingsAccountCreateManyInput;
  savingsTransaction: Prisma.SavingsTransactionCreateManyInput;
  splitRule: Prisma.SplitRuleCreateManyInput;
  savingsGroup: Prisma.SavingsGroupCreateManyInput;
  savingsGroupMember: Prisma.SavingsGroupMemberCreateManyInput;
  groupContribution: Prisma.GroupContributionCreateManyInput;
  groupPayout: Prisma.GroupPayoutCreateManyInput;
  consentRequest: Prisma.ConsentRequestCreateManyInput;
  passportAccessLog: Prisma.PassportAccessLogCreateManyInput;
  campaign: Prisma.CampaignCreateManyInput;
  pledge: Prisma.PledgeCreateManyInput;
  pledgePayback: Prisma.PledgePaybackCreateManyInput;
  pledgeProblem: Prisma.PledgeProblemCreateManyInput;
  loan: Prisma.LoanCreateManyInput;
  inputVoucher: Prisma.InputVoucherCreateManyInput;
  voucherRedemption: Prisma.VoucherRedemptionCreateManyInput;
  loanRepayment: Prisma.LoanRepaymentCreateManyInput;
  policy: Prisma.PolicyCreateManyInput;
  premiumPayment: Prisma.PremiumPaymentCreateManyInput;
  triggerEvent: Prisma.TriggerEventCreateManyInput;
  claim: Prisma.ClaimCreateManyInput;
  marketOrder: Prisma.MarketOrderCreateManyInput;
  marketOrderItem: Prisma.MarketOrderItemCreateManyInput;
  marketOrderEvent: Prisma.MarketOrderEventCreateManyInput;
  marketStockMove: Prisma.MarketStockMoveCreateManyInput;
  notification: Prisma.NotificationCreateManyInput;
  ussdSessionLog: Prisma.UssdSessionLogCreateManyInput;
  inboundSms: Prisma.InboundSmsCreateManyInput;
};
/** Parents before children. */
const ORDER: (keyof Rows)[] = [
  "user",
  "farmer",
  "wallet",
  "farmPlot",
  "cropCycle",
  "collectionPoint",
  "priceList",
  "purchaseBatch",
  "purchase",
  "payment",
  "paymentSplit",
  "providerInstruction",
  "farmRecord",
  "seasonSummary",
  "savingsAccount",
  "savingsTransaction",
  "splitRule",
  "savingsGroup",
  "savingsGroupMember",
  "groupContribution",
  "groupPayout",
  "consentRequest",
  "passportAccessLog",
  "campaign",
  "pledge",
  "pledgePayback",
  "pledgeProblem",
  "loan",
  "inputVoucher",
  "voucherRedemption",
  "loanRepayment",
  "policy",
  "premiumPayment",
  "triggerEvent",
  "claim",
  "marketOrder",
  "marketOrderItem",
  "marketOrderEvent",
  "marketStockMove",
  "notification",
  "ussdSessionLog",
  "inboundSms",
];

export async function demoHistory(now = new Date()): Promise<boolean> {
  if (await prisma.idSequence.findUnique({ where: { key: MARK } })) return false;
  await prisma.$transaction((tx) => build(tx, now), { maxWait: 20_000, timeout: 280_000 });
  return true;
}

async function build(tx: Tx, now: Date) {
  // Taken first: a second run started at the same time waits here, then fails on nothing it wrote.
  if ((await nextSequenceValue(tx, MARK)) !== 1) return;
  const start = plus(now, -365);
  const rows = Object.fromEntries(ORDER.map((k) => [k, []])) as unknown as {
    [K in keyof Rows]: Rows[K][];
  };
  type Entry = { code: string; ownerType: string; ownerId: string; name: string };
  const accounts = new Map<string, Entry>();
  const journals: {
    debit: string;
    credit: string;
    amount: string;
    paymentId: string;
    memo: string;
    at: Date;
  }[] = [];

  // ---- People and organisations ------------------------------------------------------------------
  const user = async (phone: string, name: string) =>
    tx.user.upsert({
      where: { phone },
      update: {},
      create: { phone, name, phoneVerified: true, createdAt: start },
    });
  const member = async (phone: string, name: string, orgId: string, role: Role) => {
    const u = await user(phone, name);
    await tx.membership.upsert({
      where: { userId_orgId_role: { userId: u.id, orgId, role } },
      update: {},
      create: { userId: u.id, orgId, role },
    });
    return u.id;
  };
  const districts = await tx.district.findMany({ include: { chiefdoms: true } });
  const district = (code: string) => districts.find((d) => d.code === code)!;
  const crops = new Map((await tx.crop.findMany()).map((c) => [c.code, c]));
  const org = async (type: OrgType, name: string, code: string) =>
    (await tx.organization.findFirst({ where: { type, name } })) ??
    (await tx.organization.create({
      data: { type, name, districtId: district(code).id, createdAt: start },
    }));

  const buyers = [
    {
      ...(await org("BUYER", "Salone Grains Aggregators Ltd", "BOM")),
      staff: "",
      admin: "",
      account: "+23277999000",
    },
    {
      ...(await org("BUYER", "Eastern Produce Exporters (demo)", "KEN")),
      staff: "",
      admin: "",
      account: "+23277999001",
    },
  ];
  for (const [i, b] of buyers.entries()) {
    b.admin = await member(
      i ? "+23276000120" : "+23276000020",
      i ? "Yusuf Kallon" : "Abu Conteh",
      b.id,
      "BUYER_ADMIN",
    );
    b.staff = await member(
      i ? "+23276000121" : "+23276000021",
      i ? "Sia Komba" : "Ramatu Kanu",
      b.id,
      "BUYER_STAFF",
    );
    await tx.buyer.upsert({
      where: { orgId: b.id },
      update: {},
      create: {
        orgId: b.id,
        type: i ? "EXPORTER" : "AGGREGATOR",
        crops: i ? ["COCOA", "COFFEE"] : ["RICE"],
        fundingProvider: "AFRIMONEY",
        fundingAccount: b.account,
      },
    });
  }
  const dealers: {
    id: string;
    orgId: string;
    user: string;
    phone: string;
    items: Prisma.DealerItemGetPayload<object>[];
    name: string;
  }[] = [];
  for (const [i, name] of ["Makeni Agro Inputs (demo)", "Kenema Farm Supplies (demo)"].entries()) {
    const code = i ? "KEN" : "BOM";
    const o = await org("AGRO_DEALER", name, code);
    const userId = await member(
      i ? "+23276000140" : "+23276000040",
      i ? "Agnes Vandi" : "Osman Bangura",
      o.id,
      "AGRO_DEALER",
    );
    const phone = i ? "+23276555101" : "+23276555100";
    const d = await tx.agroDealer.upsert({
      where: { orgId: o.id },
      update: {},
      create: {
        orgId: o.id,
        districtId: district(code).id,
        payoutMsisdn: phone,
        payoutProvider: "ORANGE_MONEY",
        verified: true,
        verifiedAt: start,
      },
      include: { catalogue: true },
    });
    let items = d.catalogue ?? (await tx.dealerItem.findMany({ where: { dealerId: d.id } }));
    if (!items.length) {
      const like = await tx.dealerItem.findMany({ where: { dealerId: dealers[0]!.id } });
      await tx.dealerItem.createMany({
        data: like.map((x) => ({
          dealerId: d.id,
          name: x.name,
          category: x.category,
          unit: x.unit,
          unitPriceLe: x.unitPriceLe,
        })),
      });
      items = await tx.dealerItem.findMany({ where: { dealerId: d.id } });
    }
    dealers.push({ id: d.id, orgId: o.id, user: userId, phone: d.payoutMsisdn, items, name });
  }
  const lenders: (Awaited<ReturnType<typeof org>> & {
    admin: string;
    officer: string;
    fi: Prisma.FinancialInstitutionGetPayload<object>;
    product: Prisma.LoanProductGetPayload<object>;
  })[] = [];
  for (const [i, name] of ["Rokel Community Bank (demo)", "Salone Microfinance (demo)"].entries()) {
    const o = await org("LENDER", name, i ? "KEN" : "BOM");
    const admin = await member(
      i ? "+23276000130" : "+23276000030",
      i ? "Emmanuel Tucker" : "Mabinty Kargbo",
      o.id,
      "LENDER_ADMIN",
    );
    const officer = await member(
      i ? "+23276000131" : "+23276000031",
      i ? "Hannah Coker" : "Ibrahim Koroma",
      o.id,
      "LENDER_OFFICER",
    );
    const fi = await tx.financialInstitution.upsert({
      where: { orgId: o.id },
      update: {},
      create: {
        orgId: o.id,
        licenceNo: "DEMO-NOT-A-LICENCE",
        fundingProvider: "ORANGE_MONEY",
        fundingAccount: "+23276900011",
        collectionAccount: "+23276900012",
        savingsAccount: "+23276900013",
      },
    });
    const product =
      (await tx.loanProduct.findFirst({
        where: { lenderOrgId: o.id, active: true },
        orderBy: { createdAt: "asc" },
      })) ??
      (await tx.loanProduct.create({
        data: {
          lenderOrgId: o.id,
          name: "Tree crop & vegetable input loan",
          description: "Seed, fertiliser and tools, repaid from sales through SaloneFarm.",
          purpose: "INPUTS",
          districtIds: ["KEN", "BOD", "KOI"].map((c) => district(c).id),
          minAmountLe: 300,
          firstCycleMaxLe: 1000,
          maxAmountLe: 4000,
          flatFeePct: 10,
          minBand: "FAIR",
          maxDebtToIncomePct: 40,
          maxRepaymentPctPerSale: 50,
          allowedCategories: ["SEED", "FERTILISER", "AGROCHEM", "TOOLS"],
          createdAt: start,
        },
      }));
    lenders.push({ ...o, admin, officer, fi, product });
  }
  const lockProduct = await tx.savingsProduct.findFirstOrThrow({
    where: { type: "HARVEST_LOCK", custodianOrgId: lenders[0]!.id },
  });
  const insurer = await tx.organization.findFirstOrThrow({
    where: { type: "INSURER", name: "Salone Demo Insurance" },
    include: { partnerProfile: true },
  });
  const partner = await tx.organization.findFirstOrThrow({
    where: { type: "CROWDFUND_PARTNER", name: "FundSalone (demo)" },
  });
  const platformAdmin = (await tx.user.findUniqueOrThrow({ where: { phone: ADMIN_PHONE } })).id;

  // ---- Farmers -----------------------------------------------------------------------------------
  type F = {
    id: string;
    ref: string;
    userId: string | null;
    name: string;
    phone: string;
    locale: "en" | "kri";
    area: (typeof AREAS)[number];
    coop: { id: string; name: string; admin: string; staff: string; account: string } | null;
    wallet: string;
    provider: MobileMoneyProvider;
    crop: string;
    joined: Date;
    demoPick: boolean;
  };
  const farmers: F[] = [];
  // The first 60 were all "registered today" by the seed: spread them over the months before.
  await tx.$executeRaw`
    UPDATE "Farmer" SET "createdAt" = ${start}::timestamp - (abs(hashtext(id)) % 70) * interval '1 day'
    WHERE phone LIKE '+2327710%' AND "createdAt" > ${start}::timestamp`;
  let phoneNo = 0;
  for (const [ai, a] of AREAS.entries()) {
    const dist = district(a.code);
    const places = dist.chiefdoms.filter((c) => !c.name.startsWith("Other"));
    let coop: F["coop"] = null;
    let agent: string | null = null;
    if (a.coop) {
      const o = await org("COOPERATIVE", a.coop, a.code);
      const n = 100 + ai * 2;
      const [adminPhone, staffPhone, agentPhone] =
        a.code === "BOM"
          ? ["+23276000002", "+23276000004", "+23276000010"]
          : a.code === "KEN"
            ? ["+23276000003", "+23276000104", "+23276000011"]
            : [`+23276000${n + 50}`, `+23276000${n + 51}`, `+23276000${n + 70}`];
      const name = (list: string[]) => `${pick(list)} ${pick(SURNAMES)}`;
      const admin = await member(adminPhone!, name(FEMALE), o.id, "COOP_ADMIN");
      const staff = await member(staffPhone!, name(MALE), o.id, "COOP_STAFF");
      agent = await member(agentPhone!, `${name(FEMALE)} (Agent)`, o.id, "AGENT");
      const settings = await tx.cooperative.upsert({
        where: { orgId: o.id },
        update: {},
        create: {
          orgId: o.id,
          mainCrops: [...a.crops],
          duesPct: 2,
          fundingProvider: "ORANGE_MONEY",
          fundingAccount: `+232769990${10 + ai}`,
          defaultLocale: ai % 2 ? "kri" : "en",
        },
      });
      coop = {
        id: o.id,
        name: o.name,
        admin,
        staff,
        account: settings.fundingAccount ?? `FUND-${o.id}`,
      };
      const existing = await tx.farmer.findMany({
        where: {
          cooperativeId: o.id,
          status: "ACTIVE",
          phone: { startsWith: "+2327710" },
          agrilinkId: { not: "AP-BOM-000001" },
        },
        include: {
          wallets: { where: { isPrimary: true } },
          plots: { include: { cropCycles: { include: { crop: true } } } },
        },
      });
      for (const f of existing)
        if (f.wallets[0])
          farmers.push({
            id: f.id,
            ref: f.agrilinkId,
            userId: f.userId,
            name: f.fullName,
            phone: f.phone,
            locale: "en",
            area: a,
            coop,
            wallet: f.wallets[0].id,
            provider: f.wallets[0].provider,
            crop: f.plots[0]?.cropCycles[0]?.crop.code ?? a.crops[0],
            joined: f.createdAt,
            demoPick: true,
          });
    }
    const joins = Array.from({ length: a.add }, () => plus(start, 5 + 350 * rnd() ** 1.25)).sort(
      (x, y) => +x - +y,
    );
    const last = await nextSequenceValue(tx, `farmer:${a.code}`, a.add);
    for (const [i, joined] of joins.entries()) {
      const female = chance(a.code === "TON" ? 0.85 : 0.52);
      const name = `${pick(female ? FEMALE : MALE)} ${pick(SURNAMES)}`;
      const locale = chance(0.45) ? "kri" : "en";
      const phone = `+2327720${String(++phoneNo).padStart(4, "0")}`;
      const id = randomUUID();
      const userId = randomUUID();
      const wallet = randomUUID();
      const provider = weighted<MobileMoneyProvider>([
        ["ORANGE_MONEY", 60],
        ["AFRIMONEY", 30],
        ["QMONEY", 10],
      ]);
      const crop = weighted([
        [a.crops[0], 55],
        [a.crops[1], 28],
        [a.crops[2], 17],
      ] as const);
      const place = places.length ? pick(places) : dist.chiefdoms[0]!;
      const tier = weighted([
        [1, 45],
        [2, 40],
        [3, 15],
      ] as const);
      const agrilinkId = `AP-${a.code}-${String(last - a.add + 1 + i).padStart(6, "0")}`;
      const duplicate = i === 9 && farmers.length > 0;
      rows.user.push({
        id: userId,
        phone,
        name,
        phoneVerified: true,
        locale,
        createdAt: joined,
      });
      rows.farmer.push({
        id,
        agrilinkId,
        userId,
        phone,
        fullName: name,
        gender: female ? "FEMALE" : "MALE",
        dateOfBirth: chance(0.95)
          ? new Date(Date.UTC(now.getUTCFullYear() - int(19, 66), int(0, 11), int(1, 28)))
          : null,
        hasDisability: chance(0.05),
        householdSize: int(2, 11),
        districtId: dist.id,
        chiefdomId: place.id,
        community: pick([
          "Masongbo",
          "Kagbo",
          "Rokulan",
          "Mabang",
          "Foindu",
          "Gbonkobana",
          "Yele",
          "Masiaka",
        ]),
        cooperativeId: coop?.id ?? null,
        registeredById: agent,
        registeredVia: coop
          ? weighted([
              ["AGENT_APP", 68],
              ["COOP_PORTAL", 14],
              ["CSV", 10],
              ["USSD", 8],
            ] as const)
          : "USSD",
        kycTier: tier,
        nin: tier === 3 ? `DEMO${String(phoneNo).padStart(6, "0")}` : null,
        status: duplicate ? "DUPLICATE_SUSPECTED" : "ACTIVE",
        duplicateOfId: duplicate ? farmers[farmers.length - 1]!.id : null,
        duplicateNote: duplicate ? "Similar name in the same village" : null,
        createdAt: joined,
      });
      rows.wallet.push({
        id: wallet,
        farmerId: id,
        provider,
        msisdn: phone,
        isPrimary: true,
        verified: tier > 1,
        accountName: tier > 1 ? name : null,
        createdAt: joined,
      });
      const plot = randomUUID();
      const acres = int(2, 12) / 2;
      rows.farmPlot.push({
        id: plot,
        farmerId: id,
        name: "Main farm",
        sizeAcres: acres,
        tenure: pick(["FAMILY", "OWNED", "RENTED", "COMMUNITY"] as const),
        createdAt: joined,
      });
      rows.cropCycle.push({
        plotId: plot,
        cropId: crops.get(crop)!.id,
        season: currentSeason(joined),
        plantedAt: joined,
        expectedYieldKg: Math.round(acres * CROPS[crop]!.kg[1]),
        createdAt: joined,
      });
      if (!duplicate)
        farmers.push({
          id,
          ref: agrilinkId,
          userId,
          name,
          phone,
          locale,
          area: a,
          coop,
          wallet,
          provider,
          crop,
          joined,
          demoPick: false,
        });
    }
  }

  // ---- Prices: a higher price every three months ---------------------------------------------------
  const payers = [
    ...new Map(
      farmers
        .filter((f) => f.coop)
        .map((f) => [f.coop!.id, { ...f.coop!, crops: f.area.crops as readonly string[] }]),
    ).values(),
    ...buyers.map((b, i) => ({
      ...b,
      crops: i
        ? ["COCOA", "COFFEE", "OIL_PALM", "PEPPER"]
        : ["RICE", "GROUNDNUT", "SWEET_POTATO", "VEGETABLES", "MAIZE"],
    })),
  ];
  const priceAt = (crop: string, at: Date) => {
    const quarter = Math.min(3, Math.floor((+at - +start) / (DAY * 91.3)));
    return D(CROPS[crop]!.price)
      .mul(0.88 + 0.04 * quarter)
      .toDecimalPlaces(2);
  };
  const current = await tx.priceList.findMany({ where: { grade: null, validTo: null } });
  for (const p of payers)
    for (const c of p.crops) {
      const cropId = crops.get(c)!.id;
      const live = current.find((x) => x.ownerOrgId === p.id && x.cropId === cropId);
      for (let q = 0; q < 4; q++) {
        const from = plus(start, q * 91.3);
        const until = q < 3 ? plus(start, (q + 1) * 91.3) : (live?.validFrom ?? null);
        if (until && until <= from) continue;
        rows.priceList.push({
          ownerOrgId: p.id,
          cropId,
          priceLe: q === 3 && !live ? CROPS[c]!.price : priceAt(c, from),
          validFrom: from,
          validTo: until,
          createdById: p.admin,
          createdAt: from,
        });
      }
    }

  // ---- Money -------------------------------------------------------------------------------------
  type SplitOut = { id: string; type: string; amountLe: string; targetId: string };
  function pay(p: {
    type: Prisma.PaymentCreateManyInput["type"];
    payer: string;
    from: string;
    farmerId: string | null;
    gross: string;
    at: Date;
    key: string;
    by?: string | null;
    purchaseId?: string;
    explanation?: unknown;
    context?: Record<string, unknown>;
    source?: string;
    failed?: boolean;
    narration: string;
    splits: {
      type: Prisma.PaymentSplitCreateManyInput["type"];
      amountLe: string;
      targetType: string;
      targetId: string;
      to: string;
      network: MobileMoneyProvider | null;
      credit: Entry;
      internal?: boolean;
    }[];
  }) {
    const id = randomUUID();
    const done = new Date(Math.min(+now, +p.at + between(0.5, 25) * 60_000));
    const status = p.failed ? "FAILED" : "SUCCESS";
    rows.payment.push({
      id,
      ref: "",
      type: p.type,
      purchaseId: p.purchaseId,
      payerOrgId: p.payer,
      farmerId: p.farmerId,
      grossLe: p.gross,
      status,
      idempotencyKey: p.key,
      approvedById: p.by,
      explanation: (p.explanation ?? undefined) as never,
      context: (p.context ?? undefined) as never,
      sourceAccountCode: p.source,
      createdAt: p.at,
      completedAt: done,
      receiptSentAt: p.failed ? null : done,
    });
    const debit: Entry = p.source
      ? {
          code: p.source,
          ownerType: p.source.split(":")[0]!,
          ownerId: p.source.split(":")[1]!,
          name: "Source account",
        }
      : {
          code: `ORG:${p.payer}:FUNDING`,
          ownerType: "ORG",
          ownerId: p.payer,
          name: "Payer funding",
        };
    accounts.set(debit.code, accounts.get(debit.code) ?? debit);
    const out: SplitOut[] = p.splits.map((s, i) => {
      const splitId = randomUUID();
      rows.paymentSplit.push({
        id: splitId,
        paymentId: id,
        order: i + 1,
        type: s.type,
        amountLe: s.amountLe,
        targetType: s.targetType,
        targetId: s.targetId,
        status,
      });
      rows.providerInstruction.push({
        splitId,
        provider: s.internal ? "INTERNAL" : "MOCK",
        network: s.internal ? null : s.network,
        environment: "MOCK",
        fromAccount: p.from,
        toAccount: s.to,
        amountLe: s.amountLe,
        narration: p.narration,
        idempotencyKey: `${p.key}:split:${i + 1}`,
        providerRef: p.failed ? null : `DEMO-${splitId.slice(0, 13)}`,
        status,
        attempts: p.failed ? 5 : 1,
        retryable: false,
        lastError: p.failed ? "WALLET_NOT_FOUND: This number has no active wallet" : null,
        nextAttemptAt: done,
        createdAt: p.at,
      });
      if (!p.failed) {
        accounts.set(s.credit.code, accounts.get(s.credit.code) ?? s.credit);
        journals.push({
          debit: debit.code,
          credit: s.credit.code,
          amount: s.amountLe,
          paymentId: id,
          memo: p.narration,
          at: done,
        });
      }
      return { id: splitId, type: s.type, amountLe: s.amountLe, targetId: s.targetId };
    });
    return { id, done, splits: out };
  }
  const walletCredit = (f: F): Entry => ({
    code: `FARMER:${f.ref}:WALLET`,
    ownerType: "FARMER",
    ownerId: f.id,
    name: `${f.name} wallet`,
  });
  const sms = (
    f: { phone: string; userId: string | null; locale: "en" | "kri" },
    key: keyof typeof SMS_TEMPLATES,
    vars: Record<string, unknown>,
    at: Date,
  ) => {
    if (at > now) return;
    const status = weighted([
      ["DELIVERED", 90],
      ["SENT", 6],
      ["FAILED", 4],
    ] as const);
    rows.notification.push({
      userId: f.userId,
      phone: f.phone,
      channel: "SMS",
      category: SMS_TEMPLATES[key].category,
      templateKey: key,
      locale: f.locale,
      renderedBody: renderTemplate(key, f.locale, vars as never),
      status,
      segments: 1,
      provider: "demo",
      attempts: status === "FAILED" ? 3 : 1,
      error: status === "FAILED" ? "Phone switched off" : null,
      sendAfter: at,
      sentAt: status === "FAILED" ? null : at,
      createdAt: at,
    });
  };

  // ---- Crowdfunding campaigns ---------------------------------------------------------------------
  type Pool = {
    id: string;
    coopId: string;
    productId: string;
    from: Date;
    until: Date;
    left: Prisma.Decimal;
    row: Prisma.CampaignCreateManyInput;
    closed: boolean;
  };
  const pools: Pool[] = [];
  const areaCoop = (code: string) => farmers.find((f) => f.area.code === code)!.coop!;
  const plans = [
    ["BOM", "Groundnut seed for the second season", 12000, 330, 270, "CLOSED", 1],
    ["TON", "Fertiliser for 40 rice farmers", 15000, 300, 235, "REPAYING", 1],
    ["KEN", "Cocoa tree care before the rains", 18000, 285, 210, "REPAYING", 1],
    ["BOD", "Oil palm seedlings and tools for Bo", 9000, 130, 60, "DEPLOYED", 1],
    ["KOI", "Vegetable seed for the dry season", 8000, 70, 12, "FUNDED", 1],
    ["KEN", "Coffee nursery for young farmers", 16000, 35, -25, "LIVE", 0.62],
    ["TON", "Rice thresher inputs pack", 14000, 210, 150, "UNFUNDED", 0.34],
    ["BOD", "Cassava cuttings for 25 farmers", 7000, 6, -40, "SUBMITTED", 0],
    ["KOI", "Pepper drying season inputs", 6000, 3, -50, "DRAFT", 0],
  ] as const;
  const campaignLast = await nextSequenceValue(tx, "campaign", plans.length);
  for (const [i, [code, title, target, opened, closed, status, share]] of plans.entries()) {
    const coop = areaCoop(code);
    const lender = lenders[AREAS.find((a) => a.code === code)!.lender]!;
    const id = randomUUID();
    const n = campaignLast - plans.length + 1 + i;
    const opensAt = plus(now, -opened);
    const closesAt = plus(now, -closed);
    const approved = ["DRAFT", "SUBMITTED"].includes(status) ? null : plus(opensAt, -2);
    const deployedAt = ["CLOSED", "REPAYING", "DEPLOYED"].includes(status)
      ? plus(closesAt, 3)
      : null;
    let raised = zero();
    const goal = D(target * share);
    for (let k = 0; raised.lt(goal) && k < 80; k++) {
      const amount = Prisma.Decimal.min(
        goal.minus(raised),
        pick([200, 250, 400, 500, 750, 1000, 1500]),
      );
      const at = plus(
        opensAt,
        between(0.2, Math.max(1, (Math.min(+closesAt, +now) - +opensAt) / DAY - 1)),
      );
      const paidBack =
        status === "CLOSED"
          ? amount
          : status === "REPAYING" && chance(0.55)
            ? amount.mul(pick([0.25, 0.5])).toDecimalPlaces(2)
            : zero();
      const pledgeId = `${id}p${k}`;
      if (paidBack.gt(0) && deployedAt)
        rows.pledgePayback.push({
          pledgeId,
          amountLe: paidBack,
          reference: `DEMO-PB-${n}-${k}`,
          source: "PARTNER_STAFF",
          createdAt: new Date(Math.min(+plus(deployedAt, 120), +now)),
        });
      // A few disagreements in every state, on the campaigns that are being repaid.
      const story = status === "REPAYING" ? DEMO_PROBLEMS[rows.pledgeProblem.length] : undefined;
      if (story && paidBack.gt(0)) rows.pledgeProblem.push({ pledgeId, ...story(now) });
      rows.pledge.push({
        id: pledgeId,
        ref: `PLG-${createHash("sha1").update(`${id}${k}`).digest("hex").slice(0, 10).toUpperCase()}`,
        campaignId: id,
        backerName: `${pick([...FEMALE, ...MALE])} ${pick(SURNAMES)} (demo)`,
        backerContact: `backer${i}${k}@example.com`,
        amountLe: amount,
        partnerRef: `DEMO-${n}-${k}`,
        repaidLe: paidBack,
        riskAcceptedAt: at,
        status: status === "UNFUNDED" ? "REFUNDED" : paidBack.gte(amount) ? "REPAID" : "CONFIRMED",
        confirmedAt: at,
        createdAt: at,
      });
      if (chance(0.12))
        rows.pledge.push({
          ref: `PLG-X${n}${String(k).padStart(3, "0")}`,
          campaignId: id,
          backerName: `${pick(MALE)} ${pick(SURNAMES)} (demo)`,
          backerContact: `late${i}${k}@example.com`,
          amountLe: 300,
          riskAcceptedAt: at,
          status: chance(0.6) ? "CANCELLED" : "PLEDGED",
          createdAt: at,
        });
      raised = raised.plus(amount);
    }
    const row: Prisma.CampaignCreateManyInput = {
      id,
      ref: `CMP-${String(n).padStart(6, "0")}`,
      slug: `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${n}`,
      cooperativeId: coop.id,
      partnerOrgId: partner.id,
      loanProductId: lender.product.id,
      title,
      story: `${coop.name} asks for help before planting. The money is lent to members as input vouchers and they repay from their sales.\n\nThis is a demo campaign. No real money is collected.`,
      targetLe: target,
      raisedLe: status === "UNFUNDED" ? 0 : raised,
      expectedReturnPct: pick([3, 4, 5]),
      riskDisclosure:
        "You can lose some or all of your money. The harvest can fail and farmers may then be unable to repay. Nobody guarantees repayment: not SaloneFarm, not the co-op, not the lender. You can't take your money out early.",
      status,
      partnerApprovedAt: approved,
      lenderApprovedAt: approved,
      opensAt,
      closesAt,
      deployedAt,
      deployReference: deployedAt ? `DEMO-TRF-${n}` : null,
      createdById: coop.admin,
      createdAt: plus(opensAt, -5),
    };
    rows.campaign.push(row);
    if (deployedAt)
      pools.push({
        id,
        coopId: coop.id,
        productId: lender.product.id,
        from: deployedAt,
        until: status === "CLOSED" ? plus(deployedAt, 150) : now,
        left: raised,
        row,
        closed: status === "CLOSED",
      });
  }

  // ---- Insurance: one cover that ended, one that runs -----------------------------------------------
  const firstOf = (n: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + n, 1));
  const spec = (metric: string, tiers: [number, number][]) =>
    ({
      metric,
      direction: "BELOW",
      tiers: tiers.map(([threshold, payoutPct]) => ({ threshold, payoutPct })),
    }) as unknown as TriggerSpec;
  const coverPlans = [
    {
      name: `Main Season Rain Cover ${firstOf(-8).getUTCFullYear()}`,
      type: "WEATHER_INDEX" as const,
      areas: ["BOM", "TON"],
      sum: 1500,
      pct: 8,
      from: firstOf(-8),
      to: plus(firstOf(-3), -1),
      spec: spec("RAINFALL_MM", [
        [100, 30],
        [50, 100],
      ]),
    },
    {
      name: "Tree Crop Harvest Cover",
      type: "AREA_YIELD" as const,
      areas: ["KEN", "BOD"],
      sum: 2000,
      pct: 7,
      from: firstOf(-3),
      to: plus(firstOf(4), -1),
      spec: spec("YIELD_KG_PER_ACRE", [
        [180, 40],
        [90, 100],
      ]),
    },
  ];
  const covers = [];
  for (const c of coverPlans) {
    const product = await tx.insuranceProduct.create({
      data: {
        insurerOrgId: insurer.id,
        name: c.name,
        description: "Demo product",
        type: c.type,
        districtIds: c.areas.map((a) => district(a).id),
        cropIds: [],
        premiumPct: c.pct,
        sumInsuredRule: "FIXED",
        fixedSumLe: c.sum,
        triggerSpec: c.spec as never,
        enrolBy: c.from,
        coverFrom: c.from,
        coverTo: c.to,
        active: false,
        createdAt: plus(c.from, -90),
      },
    });
    covers.push({
      ...c,
      product,
      premium: D(c.sum).mul(c.pct).div(100).toFixed(2),
      policies: [] as { row: Prisma.PolicyCreateManyInput; f: F }[],
    });
  }

  // ---- Each farmer's year --------------------------------------------------------------------------
  const batches = new Map<string, Prisma.PurchaseBatchCreateManyInput>();
  const points = new Map<string, string>();
  for (const p of payers) {
    const id = randomUUID();
    rows.collectionPoint.push({
      id,
      ownerOrgId: p.id,
      name: "Main store (demo)",
      community: "Town centre",
      createdAt: start,
    });
    points.set(p.id, id);
  }
  const consentFor = (
    f: F,
    lenderNo: number,
    at: Date,
    by: string,
    scope: "PASSPORT_DETAILED" | "PASSPORT_SUMMARY" | "RECORDS_FULL",
    status: Prisma.ConsentRequestCreateManyInput["status"],
    channel: string,
  ) => {
    const id = randomUUID();
    const granted = status === "GRANTED" || status === "REVOKED" || status === "EXPIRED";
    const months = status === "EXPIRED" ? 3 : 12;
    rows.consentRequest.push({
      id,
      ref: "",
      farmerId: f.id,
      requesterOrgId: lenders[lenderNo]!.id,
      requestedById: by,
      scope,
      purpose: "assess an input loan",
      durationMonths: months,
      status,
      channel,
      respondedAt: status === "REQUESTED" ? null : plus(at, 0.4),
      grantedAt: granted ? plus(at, 0.4) : null,
      expiresAt: granted ? plus(at, months * 30.4) : null,
      revokedAt: status === "REVOKED" ? plus(at, 40) : null,
      createdAt: at,
    });
    if (granted)
      for (let k = int(1, 3); k > 0; k--) {
        const viewedAt = plus(at, between(0.5, 25));
        if (viewedAt < now)
          rows.passportAccessLog.push({
            consentId: id,
            viewerUserId: by,
            viewerOrgId: lenders[lenderNo]!.id,
            farmerId: f.id,
            scope,
            viewedAt,
          });
      }
    return id;
  };
  const savers = new Map<
    string,
    { row: Prisma.SavingsAccountCreateManyInput; balance: Prisma.Decimal; f: F }
  >();
  const release = nextReleaseDate(lockProduct.releaseMonthDay ?? "04-01", plus(start, 1));

  for (const f of farmers) {
    // The live demo needs these four Bombali farmers' next sales untouched; their past is fine.
    const lender = lenders[f.area.lender]!;
    const days = (+now - +f.joined) / DAY;
    const sales: Date[] = [];
    const wanted = Math.round((days / 365) * between(3, 7.5));
    for (let guard = 0; sales.length < wanted && guard < 60; guard++) {
      const at = plus(f.joined > start ? f.joined : start, between(3, Math.min(days, 365)));
      const recent = +now - +at < 9 * DAY;
      if (
        at >= now ||
        (recent && f.area.code === "BOM") ||
        rnd() * 1.6 > SALES_BY_MONTH[at.getUTCMonth()]!
      )
        continue;
      sales.push(at);
    }
    // Loan and savings decisions
    let account: typeof savers extends Map<string, infer V> ? V | null : never = null;
    const openAt = plus(f.joined > start ? f.joined : start, between(2, 60));
    const saves = f.coop && !f.demoPick && chance(0.55) && openAt < now;
    const pct = pick([10, 10, 15, 15, 20, 25]);
    type LoanState = {
      row: Prisma.LoanCreateManyInput;
      due: Prisma.Decimal;
      repaid: Prisma.Decimal;
      rule: Prisma.SplitRuleCreateManyInput;
      start: Date;
      dueDate: Date;
    };
    let loan: LoanState | null = null;
    let loanAt: Date | null = null;
    if (f.coop && days > 70 && !f.demoPick && chance(0.62)) {
      for (let k = 0; k < 25 && !loanAt; k++) {
        const at = plus(f.joined > start ? f.joined : start, between(35, Math.min(days, 365) - 8));
        if (rnd() * 1.6 < LOANS_BY_MONTH[at.getUTCMonth()]!) loanAt = at;
      }
    }
    const cover =
      f.coop && !f.demoPick ? covers.find((c) => c.areas.includes(f.area.code)) : undefined;
    const before =
      cover &&
      sales
        .filter((s) => s < plus(cover.from, -12) && s > plus(cover.from, -85))
        .sort((a, b) => +a - +b)[0];
    const wantsCover =
      cover && f.joined < plus(cover.from, -40) && (before ? chance(0.85) : chance(0.12));
    let policy: {
      row: Prisma.PolicyCreateManyInput;
      rule: Prisma.SplitRuleCreateManyInput;
      from: Date;
    } | null = null;
    if (cover && wantsCover) {
      const at = before ? plus(before, -2) : plus(cover.from, -20);
      const id = randomUUID();
      const terms = {
        insurerName: insurer.name,
        productName: cover.name,
        premiumLe: cover.premium,
        sumInsuredLe: D(cover.sum).toFixed(2),
        enrolBy: cover.from,
        coverFrom: cover.from,
        coverTo: cover.to,
        spec: cover.spec,
        districtId: district(f.area.code).id,
        districtName: district(f.area.code).name,
        mode: "SALES" as const,
      };
      const rule: Prisma.SplitRuleCreateManyInput = {
        id: randomUUID(),
        farmerId: f.id,
        type: "INSURANCE_PREMIUM",
        priority: 10,
        mode: "OUTSTANDING_BALANCE",
        targetType: "POLICY",
        targetId: id,
        active: false,
        consentRef: "POLICY:demo",
        validFrom: at,
        validTo: cover.from,
        createdAt: at,
      };
      const row: Prisma.PolicyCreateManyInput = {
        id,
        ref: "",
        productId: cover.product.id,
        farmerId: f.id,
        districtId: district(f.area.code).id,
        sumInsuredLe: cover.sum,
        premiumLe: cover.premium,
        premiumPaidLe: 0,
        premiumMode: "SALES",
        status: "LAPSED",
        coverFrom: cover.from,
        coverTo: cover.to,
        disclosure: {
          en: coverDisclosure(terms, "en").lines,
          kri: coverDisclosure(terms, "kri").lines,
        } as never,
        disclosureAcceptedAt: at,
        acceptedVia: chance(0.4) ? "USSD" : "APP",
        closedAt: cover.from,
        splitRuleId: rule.id,
        createdAt: at,
      };
      rows.policy.push(row);
      rows.splitRule.push(rule);
      policy = { row, rule, from: at };
      cover.policies.push({ row, f });
    }

    type Ev = { at: Date; run: () => void };
    const events: Ev[] = [];
    if (saves)
      events.push({
        at: openAt,
        run: () => {
          const rule = randomUUID();
          const row: Prisma.SavingsAccountCreateManyInput = {
            id: randomUUID(),
            ref: "",
            farmerId: f.id,
            productId: lockProduct.id,
            status: "ACTIVE",
            autoSavePct: pct,
            autoSavePaused: false,
            lockedUntil: nextReleaseDate(lockProduct.releaseMonthDay ?? "04-01", now),
            splitRuleId: rule,
            openedVia: weighted([
              ["APP", 40],
              ["AGENT_ASSISTED", 35],
              ["USSD", 25],
            ] as const),
            createdAt: openAt,
          };
          rows.savingsAccount.push(row);
          rows.splitRule.push({
            id: rule,
            farmerId: f.id,
            type: "SAVINGS",
            priority: 20,
            mode: "PERCENT",
            value: pct,
            ofGross: false,
            targetType: "SAVINGS_ACCOUNT",
            targetId: row.id!,
            consentRef: "SAVINGS:demo",
            validFrom: openAt,
            createdAt: openAt,
          });
          account = { row, balance: zero(), f };
          savers.set(row.id!, account);
        },
      });
    const takeOut = (at: Date, early: boolean) => {
      if (!account || account.balance.lt(20)) return;
      const total = early ? account.balance.mul(0.6).toDecimalPlaces(2) : account.balance;
      const fee = early ? total.mul(0.02).toDecimalPlaces(2) : zero();
      const net = total.minus(fee);
      const id = account.row.id!;
      const source = `SAVINGS:${id}`;
      const p = pay({
        type: "SAVINGS_RELEASE",
        payer: lockProduct.custodianOrgId,
        from: lenders[0]!.fi.savingsAccount ?? "SAVINGS",
        farmerId: f.id,
        gross: net.toFixed(2),
        at,
        key: `demo-history:release:${id}:${at.getTime()}`,
        source,
        context: { savingsAccountId: id, feeLe: fee.toFixed(2), early },
        narration: "SaloneFarm savings",
        splits: [
          {
            type: "FARMER_WALLET",
            amountLe: net.toFixed(2),
            targetType: "WALLET",
            targetId: f.wallet,
            to: f.phone,
            network: f.provider,
            credit: walletCredit(f),
          },
        ],
      });
      account.balance = account.balance.minus(net);
      rows.savingsTransaction.push({
        accountId: id,
        type: early ? "EARLY_WITHDRAWAL" : "RELEASE",
        amountLe: net,
        balanceAfterLe: account.balance,
        paymentId: p.id,
        splitId: p.splits[0]!.id,
        createdAt: p.done,
      });
      if (fee.gt(0)) {
        account.balance = account.balance.minus(fee);
        rows.savingsTransaction.push({
          accountId: id,
          type: "FEE",
          amountLe: fee,
          balanceAfterLe: account.balance,
          paymentId: p.id,
          splitId: p.splits[0]!.id,
          note: "Early withdrawal fee",
          createdAt: p.done,
        });
        const code = `ORG:${lockProduct.custodianOrgId}:FEES`;
        accounts.set(code, {
          code,
          ownerType: "ORG",
          ownerId: lockProduct.custodianOrgId,
          name: "Fees earned",
        });
        journals.push({
          debit: source,
          credit: code,
          amount: fee.toFixed(2),
          paymentId: p.id,
          memo: "Early withdrawal fee",
          at: p.done,
        });
      }
    };
    if (release < now) events.push({ at: release, run: () => takeOut(release, false) });
    if (chance(0.12)) {
      const at = plus(now, -between(5, 120));
      events.push({ at, run: () => takeOut(at, true) });
    }
    if (loanAt) {
      const at = loanAt;
      events.push({
        at,
        run: () => {
          const age = (+now - +at) / DAY;
          const dealer = dealers[["KEN", "BOD", "KOI"].includes(f.area.code) ? 1 : 0]!;
          const item = (n: string) =>
            dealer.items.find((i) => i.name.startsWith(n)) ?? dealer.items[0]!;
          const basket = pick([
            [
              ["NPK", 1],
              ["NERICA", 1],
            ],
            [
              ["NPK", 1],
              ["Urea", 1],
            ],
            [
              ["Urea", 1],
              ["NERICA", 1],
              ["Herbicide", 1],
            ],
            [
              ["NPK", 2],
              ["Groundnut", 1],
            ],
            [
              ["NERICA", 2],
              ["Groundnut", 1],
              ["Herbicide", 1],
            ],
          ] as [string, number][][]).map(([n, qty]) => ({ i: item(n), qty }));
          const lines = basket.map(({ i, qty }) => ({
            itemId: i.id,
            name: i.name,
            category: i.category,
            qty,
            unitPriceLe: i.unitPriceLe.toFixed(2),
            totalLe: i.unitPriceLe.mul(qty).toFixed(2),
          }));
          const value = lines.reduce((s, l) => s.plus(l.totalLe), zero());
          const cost = loanCost(value.toFixed(2), lender.product.flatFeePct.toString());
          const dueDate = plus(at, int(120, 200));
          const id = randomUUID();
          const declined = chance(0.1);
          const consentId = consentFor(
            f,
            f.area.lender,
            at,
            lender.officer,
            "PASSPORT_DETAILED",
            "GRANTED",
            "LOAN_APPLICATION",
          );
          const row: Prisma.LoanCreateManyInput = {
            id,
            ref: "",
            farmerId: f.id,
            productId: lender.product.id,
            lenderOrgId: lender.id,
            status: "DISBURSED",
            requestedLe: value,
            season: currentSeason(at),
            scoreAtApplication: int(41, 82),
            bandAtApplication: pick(["FAIR", "FAIR", "GOOD"] as const),
            disclosureAcceptedAt: at,
            acceptedVia: "APP",
            disclosure: disclosure({
              lenderName: lender.name,
              productName: lender.product.name,
              principalLe: value.toFixed(2),
              flatFeePct: lender.product.flatFeePct.toString(),
              maxRepaymentPctPerSale: lender.product.maxRepaymentPctPerSale.toString(),
              dueDate,
              voucherValidDays: lender.product.voucherValidDays,
            }) as never,
            appliedVia: chance(0.8) ? "FARMER_APPLICATION" : "LENDER_OFFER",
            consentId,
            createdAt: at,
          };
          rows.loan.push(row);
          if (declined) {
            row.status = "DECLINED";
            row.declineReason = pick([
              "Farm records are not complete yet",
              "Another loan is still open",
              "Too few sales through SaloneFarm",
            ]);
            return;
          }
          if (age < 12 && f.area.lender === 1) {
            row.status = "APPLIED";
            return;
          }
          const approvedAt = plus(at, between(0.3, 2.5));
          const rule: Prisma.SplitRuleCreateManyInput = {
            id: randomUUID(),
            farmerId: f.id,
            type: "LOAN_REPAYMENT",
            priority: 1,
            mode: "OUTSTANDING_BALANCE",
            targetType: "LOAN",
            targetId: id,
            active: true,
            consentRef: "LOAN:demo",
            validFrom: approvedAt,
            createdAt: approvedAt,
          };
          rows.splitRule.push(rule);
          const pool = pools.find(
            (p) =>
              p.coopId === f.coop!.id &&
              p.productId === lender.product.id &&
              approvedAt >= p.from &&
              approvedAt <= p.until &&
              p.left.gte(value),
          );
          if (pool) pool.left = pool.left.minus(value);
          Object.assign(row, {
            approvedLe: value,
            feeLe: cost.feeLe,
            totalDueLe: cost.totalLe,
            repaidLe: 0,
            dueDate,
            approvedById: lender.admin,
            approvedAt,
            disbursedAt: approvedAt,
            coolingOffUntil: plus(approvedAt, 1),
            splitRuleId: rule.id,
            campaignId: pool?.id ?? null,
          });
          const voucherId = randomUUID();
          const unused = age < 25;
          const seed = createHash("sha256").update(id).digest();
          let used = 0;
          rows.inputVoucher.push({
            id: voucherId,
            code: generateVoucherCode((n) => seed.subarray(used, (used += n))),
            loanId: id,
            farmerId: f.id,
            funderOrgId: lender.id,
            valueLe: value,
            remainingLe: unused ? value : 0,
            allowedCategories: lender.product.allowedCategories,
            allowedDealerIds: lender.product.eligibleDealerIds,
            status: unused ? "ISSUED" : "REDEEMED",
            issuedAt: approvedAt,
            expiresAt: plus(approvedAt, lender.product.voucherValidDays),
            closedAt: unused ? null : plus(approvedAt, 6),
          });
          if (unused) {
            row.feeLe = 0;
            row.totalDueLe = 0;
            return;
          }
          const redeemedAt = plus(approvedAt, between(1, 6));
          const redemption = randomUUID();
          const p = pay({
            type: "VOUCHER_SETTLEMENT",
            payer: lender.id,
            from: lender.fi.fundingAccount ?? "FUND",
            farmerId: f.id,
            gross: value.toFixed(2),
            at: redeemedAt,
            key: `redemption:${redemption}`,
            by: dealer.user,
            context: { redemptionId: redemption, loanId: id },
            narration: "SaloneFarm voucher",
            splits: [
              {
                type: "DEALER_SETTLEMENT",
                amountLe: value.toFixed(2),
                targetType: "DEALER",
                targetId: dealer.id,
                to: dealer.phone,
                network: "ORANGE_MONEY",
                credit: {
                  code: `DEALER:${dealer.id}`,
                  ownerType: "DEALER",
                  ownerId: dealer.id,
                  name: "Agro-dealer settlements",
                },
              },
            ],
          });
          rows.voucherRedemption.push({
            id: redemption,
            ref: "",
            voucherId,
            dealerId: dealer.id,
            items: lines as never,
            amountLe: value,
            farmerOtpVerified: true,
            redeemedById: dealer.user,
            settlementPaymentId: p.id,
            settledAt: p.done,
            createdAt: redeemedAt,
          });
          rows.farmRecord.push({
            farmerId: f.id,
            season: currentSeason(redeemedAt),
            type: "INPUT_PURCHASE",
            description: `Voucher at ${dealer.name}: ${lines.map((l) => `${l.name} x${l.qty}`).join(", ")}`,
            amountLe: value,
            occurredAt: redeemedAt,
            source: "AUTO_VOUCHER",
            verification: "SYSTEM_VERIFIED",
            sourceRef: `redemption:${redemption}`,
            createdById: dealer.user,
            createdAt: redeemedAt,
          });
          loan = { row, due: D(cost.totalLe), repaid: zero(), rule, start: redeemedAt, dueDate };
        },
      });
    }
    const struggling = chance(0.2);
    for (const at of sales)
      events.push({
        at,
        run: () => {
          // A bad season: nothing to sell, so the loan is paid late.
          if (struggling && loan) return;
          const buyer = buyers[["KEN", "BOD", "KOI"].includes(f.area.code) ? 1 : 0]!;
          const toCoop = f.coop && chance(0.8);
          const payer = toCoop
            ? payers.find((p) => p.id === f.coop!.id)!
            : payers.find((p) => p.id === buyer.id)!;
          const crop = f.crop;
          const qty = int(...CROPS[crop]!.kg);
          const price = priceAt(crop, at);
          const gross = price.mul(qty).toDecimalPlaces(2);
          const truck = chance(0.2) ? D(pick([30, 50, 80])) : zero();
          const net = gross.minus(truck);
          // Weekly batches; the last one is still being filled.
          const week = Math.floor((+at - +start) / (7 * DAY));
          const end = plus(start, (week + 1) * 7);
          const open = end > now;
          const key = `${payer.id}:${week}`;
          const approvedAt = plus(end, 0.3) < now ? plus(end, 0.3) : now;
          let batch = batches.get(key);
          if (!batch) {
            batch = {
              id: randomUUID(),
              ref: "",
              ownerOrgId: payer.id,
              collectionPointId: points.get(payer.id),
              status: open ? "OPEN" : "APPROVED",
              createdById: payer.staff,
              submittedById: open ? null : payer.staff,
              submittedAt: open ? null : end,
              approvedById: open ? null : payer.admin,
              approvedAt: open ? null : approvedAt,
              createdAt: at,
            };
            batches.set(key, batch);
            rows.purchaseBatch.push(batch);
          }
          if (at < (batch.createdAt as Date)) batch.createdAt = at;
          const id = randomUUID();
          const age = (+now - +at) / DAY;
          const fate = open
            ? "RECORDED"
            : age < 45 && chance(0.05)
              ? "DISPUTED"
              : weighted([
                  ["PAID", 965],
                  ["PAYMENT_FAILED", age < 120 ? 20 : 6],
                  ["CANCELLED", 15],
                ] as const);
          const argued = fate === "PAID" && chance(0.03);
          const purchase: Prisma.PurchaseCreateManyInput = {
            id,
            ref: "",
            clientRef: `demo-history:${id}`,
            farmerId: f.id,
            buyerOrgId: payer.id,
            cooperativeId: f.coop?.id ?? null,
            batchId: batch.id!,
            cropId: crops.get(crop)!.id,
            quantity: qty,
            bags: Math.ceil(qty / 50),
            unitPriceLe: price,
            listPriceLe: price,
            grossLe: gross,
            deductions: (truck.gt(0)
              ? [{ type: "TRANSPORT", amountLe: truck.toFixed(2), note: "Truck" }]
              : []) as never,
            deductionsLe: truck,
            netLe: net,
            status: fate,
            recordedById: payer.staff,
            recordedAt: at,
            ackDeadline: plus(at, 2),
            farmerAcknowledgedAt:
              fate !== "DISPUTED" && !argued && chance(0.65) ? plus(at, 0.1) : null,
            ...(fate === "DISPUTED" || argued
              ? {
                  disputedAt: plus(at, 0.2),
                  disputeReason: pick([
                    "Weight was lower than my own scale",
                    "Two bags were not counted",
                    "The price is not what we agreed",
                  ]),
                }
              : {}),
            ...(argued
              ? {
                  disputeResolvedAt: plus(at, 2),
                  disputeResolution: "Weighed again with the farmer. Both agree.",
                }
              : {}),
            ...(fate === "PAID" || fate === "PAYMENT_FAILED"
              ? { approvedById: payer.admin, approvedAt }
              : {}),
            ...(fate === "CANCELLED"
              ? { cancelledAt: plus(at, 0.5), cancelReason: "Recorded twice" }
              : {}),
          };
          rows.purchase.push(purchase);
          if (fate === "CANCELLED") return;
          rows.farmRecord.push({
            farmerId: f.id,
            season: currentSeason(at),
            type: "SALE",
            cropId: crops.get(crop)!.id,
            description: `Sold to ${payer.name}`,
            quantity: qty,
            unit: "kg",
            amountLe: net,
            occurredAt: at,
            source: "AUTO_PURCHASE",
            verification: "SYSTEM_VERIFIED",
            sourceRef: `purchase:${id}`,
            createdById: payer.staff,
            createdAt: at,
          });
          if (fate !== "PAID" && fate !== "PAYMENT_FAILED") return;
          const failed = fate === "PAYMENT_FAILED";
          const rules: WaterfallRule[] = [];
          if (!failed) {
            if (loan && loan.start < approvedAt && loan.due.gt(loan.repaid))
              rules.push({
                id: loan.rule.id!,
                type: "LOAN_REPAYMENT",
                priority: 1,
                mode: "OUTSTANDING_BALANCE",
                outstandingLe: loan.due.minus(loan.repaid).toFixed(2),
                maxPct: lender.product.maxRepaymentPctPerSale.toString(),
                targetType: "LOAN",
                targetId: loan.row.id!,
              });
            if (
              policy &&
              policy.from < at &&
              approvedAt < cover!.from &&
              D(policy.row.premiumPaidLe as never).lt(cover!.premium)
            )
              rules.push({
                id: policy.rule.id!,
                type: "INSURANCE_PREMIUM",
                priority: 10,
                mode: "OUTSTANDING_BALANCE",
                outstandingLe: D(cover!.premium)
                  .minus(policy.row.premiumPaidLe as never)
                  .toFixed(2),
                maxPct: 30,
                targetType: "POLICY",
                targetId: policy.row.id!,
              });
            if (account && (account.row.createdAt as Date) < approvedAt)
              rules.push({
                id: account.row.splitRuleId!,
                type: "SAVINGS",
                priority: 20,
                mode: "PERCENT",
                value: pct,
                targetType: "SAVINGS_ACCOUNT",
                targetId: account.row.id!,
              });
            if (f.coop)
              rules.push({
                id: `dues:${f.coop.id}`,
                type: "COOP_DUES",
                priority: 90,
                mode: "PERCENT",
                value: 2,
                ofGross: true,
                targetType: "COOPERATIVE",
                targetId: f.coop.id,
              });
          }
          const wf = computeWaterfall(net.toFixed(2), rules, {
            targetType: "WALLET",
            targetId: f.wallet,
          });
          const p = pay({
            type: "BUYER_TO_FARMER",
            payer: payer.id,
            from: payer.account,
            farmerId: f.id,
            gross: net.toFixed(2),
            at: approvedAt,
            key: `purchase:${id}`,
            by: payer.admin,
            purchaseId: id,
            explanation: wf,
            failed,
            narration: `SaloneFarm ${crops.get(crop)!.name}`,
            splits: wf.splits.map((s) => {
              const base = {
                type: s.type,
                amountLe: s.amountLe,
                targetType: s.targetType,
                targetId: s.targetId,
              };
              switch (s.type) {
                case "LOAN_REPAYMENT":
                  return {
                    ...base,
                    to: lender.fi.collectionAccount ?? "LOAN",
                    network: "ORANGE_MONEY",
                    credit: {
                      code: `LOAN:${s.targetId}`,
                      ownerType: "LOAN",
                      ownerId: s.targetId,
                      name: "Loan repayments",
                    },
                  };
                case "SAVINGS":
                  return {
                    ...base,
                    to: lenders[0]!.fi.savingsAccount ?? "SAVINGS",
                    network: "ORANGE_MONEY",
                    credit: {
                      code: `SAVINGS:${s.targetId}`,
                      ownerType: "SAVINGS",
                      ownerId: s.targetId,
                      name: "Savings",
                    },
                  };
                case "INSURANCE_PREMIUM":
                  return {
                    ...base,
                    to: insurer.partnerProfile?.fundingAccount ?? "INSURANCE",
                    network: "ORANGE_MONEY",
                    credit: {
                      code: `POLICY:${s.targetId}`,
                      ownerType: "POLICY",
                      ownerId: s.targetId,
                      name: "Insurance",
                    },
                  };
                case "COOP_DUES":
                  return {
                    ...base,
                    to: f.coop!.account,
                    network: "ORANGE_MONEY",
                    internal: payer.id === f.coop!.id,
                    credit: {
                      code: `ORG:${s.targetId}:DUES`,
                      ownerType: "ORG",
                      ownerId: s.targetId,
                      name: "Co-op dues",
                    },
                  };
                default:
                  return { ...base, to: f.phone, network: f.provider, credit: walletCredit(f) };
              }
            }),
          });
          if (failed) return;
          sms(
            f,
            "payment.receipt",
            {
              org: payer.name,
              net: formatLe(net.toFixed(2)),
              qty: `${qty}kg`,
              crop: crops.get(crop)!.name,
              breakdown: `You ${formatLe(wf.farmerLe)}`,
              ref: "PAY-DEMO",
            },
            p.done,
          );
          for (const s of p.splits) {
            if (s.type === "LOAN_REPAYMENT" && loan) {
              loan.repaid = loan.repaid.plus(s.amountLe);
              loan.row.repaidLe = loan.repaid;
              loan.row.status = "REPAYING";
              rows.loanRepayment.push({
                loanId: loan.row.id!,
                amountLe: s.amountLe,
                source: "HARVEST_SPLIT",
                paymentId: p.id,
                splitId: s.id,
                createdAt: p.done,
              });
              if (loan.repaid.gte(loan.due)) {
                loan.row.status = "REPAID";
                loan.row.repaidAt = p.done;
                if (p.done > plus(loan.dueDate, 14)) loan.row.lateAt = plus(loan.dueDate, 14);
                loan.rule.active = false;
              }
            } else if (s.type === "SAVINGS" && account) {
              account.balance = account.balance.plus(s.amountLe);
              rows.savingsTransaction.push({
                accountId: account.row.id!,
                type: "CREDIT_AUTO",
                amountLe: s.amountLe,
                balanceAfterLe: account.balance,
                paymentId: p.id,
                splitId: s.id,
                createdAt: p.done,
              });
            } else if (s.type === "INSURANCE_PREMIUM" && policy) {
              const paid = D(policy.row.premiumPaidLe as never).plus(s.amountLe);
              policy.row.premiumPaidLe = paid;
              rows.premiumPayment.push({
                policyId: policy.row.id!,
                amountLe: s.amountLe,
                source: "HARVEST_SPLIT",
                paymentId: p.id,
                splitId: s.id,
                createdAt: p.done,
              });
              if (paid.gte(cover!.premium))
                Object.assign(policy.row, {
                  status: cover!.to < now ? "EXPIRED" : "ACTIVE",
                  activatedAt: p.done,
                  closedAt: cover!.to < now ? cover!.to : null,
                });
            }
          }
        },
      });
    events.sort((a, b) => +a.at - +b.at);
    for (const e of events) e.run();

    // Closures above change `loan`, which the compiler can't see.
    const l = loan as LoanState | null;
    if (l && l.row.status !== "REPAID" && plus(l.dueDate, 14) < now) {
      const veryLate = plus(l.dueDate, 100) < now;
      Object.assign(l.row, {
        status: veryLate ? "DEFAULTED" : "LATE",
        lateAt: plus(l.dueDate, 14),
        defaultedAt: veryLate ? plus(l.dueDate, 100) : null,
        lastReminderAt: plus(now, -2),
      });
    }
    if (l && l.row.status === "REPAID")
      sms(
        f,
        "loan.repaid",
        { amount: "Le 200", ref: "LN-DEMO", left: "Le 0", full: "ontime", limit: "Le 1,500" },
        l.row.repaidAt as Date,
      );

    // Costs the farmer or agent wrote down
    const from = f.joined > start ? f.joined : start;
    for (let k = Math.round((Math.min(days, 365) / 365) * between(1, 9)); k > 0; k--) {
      const at = plus(from, between(1, Math.max(2, Math.min(days, 365) - 1)));
      const type = weighted([
        ["LABOUR", 34],
        ["INPUT_PURCHASE", 24],
        ["LAND_PREP", 18],
        ["TRANSPORT", 14],
        ["OTHER_COST", 10],
      ] as const);
      const own = chance(0.55);
      rows.farmRecord.push({
        farmerId: f.id,
        season: currentSeason(at),
        type,
        amountLe: int(4, type === "LABOUR" ? 60 : 40) * 10,
        occurredAt: at,
        description: {
          LABOUR: "Weeding group",
          INPUT_PURCHASE: "Seed from the market",
          LAND_PREP: "Brushing and digging",
          TRANSPORT: "Transport to the store",
          OTHER_COST: "Bags and rope",
        }[type],
        source: own ? (chance(0.6) ? "USSD" : "APP") : "AGENT",
        verification: own ? "SELF_REPORTED" : "AGENT_CONFIRMED",
        createdById: f.userId,
        createdAt: at,
      });
    }
    if (!f.demoPick && chance(0.16)) {
      const at = plus(from, between(2, Math.max(3, days < 365 ? days - 1 : 364)));
      if (at < now)
        consentFor(
          f,
          f.area.lender,
          at,
          lender.officer,
          pick(["PASSPORT_SUMMARY", "RECORDS_FULL"] as const),
          weighted([
            ["DECLINED", 40],
            ["REVOKED", +now - +at > 60 * DAY ? 25 : 0],
            ["EXPIRED", +now - +at > 100 * DAY ? 20 : 0],
            ["REQUESTED", +now - +at < 25 * DAY ? 60 : 0],
          ] as const),
          chance(0.5) ? "USSD" : "APP",
        );
    }
    if (f.joined > start)
      sms(f, "farmer.welcome", { name: f.name, id: f.ref }, plus(f.joined, 0.001));
  }
  for (const a of savers.values()) a.row.balanceLe = a.balance;

  // A closed campaign had every loan repaid; otherwise it is still repaying.
  for (const p of pools) {
    const loans = rows.loan.filter((l) => l.campaignId === p.id);
    if (p.closed) for (const l of loans) if (l.status !== "REPAID") l.campaignId = null;
    if (!p.closed)
      p.row.status = loans.some((l) => D((l.repaidLe ?? 0) as never).gt(0))
        ? "REPAYING"
        : "DEPLOYED";
  }

  // ---- Insurance readings and payouts ---------------------------------------------------------------
  for (const c of covers) {
    for (
      let m = new Date(c.from), n = 0;
      m < c.to && plus(m, 32) < now;
      m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1)), n++
    ) {
      const at = plus(new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1)), 3);
      if (at > now) break;
      for (const [k, code] of c.areas.entries()) {
        const districtId = district(code).id;
        const rain = c.type === "WEATHER_INDEX";
        const value = rain
          ? n === 2 && k === 0
            ? 82.5
            : n === 3 && k === 1
              ? 44
              : int(130, 310)
          : n === 0 && k === 0
            ? 165
            : int(200, 320);
        const r = evaluateTrigger(c.spec, districtId, value);
        const eventId = randomUUID();
        rows.triggerEvent.push({
          id: eventId,
          productId: c.product.id,
          districtId,
          period: monthOf(m),
          source: "INSURER_UPLOAD",
          value,
          data: { value },
          triggered: r.triggered,
          payoutPct: r.payoutPct,
          createdById: null,
          createdAt: at,
        });
        if (!r.triggered) continue;
        for (const { row, f } of c.policies) {
          if (row.districtId !== districtId || !row.activatedAt) continue;
          const amount = claimAmount(D(c.sum).toFixed(2), r.payoutPct!, "0");
          const claimId = randomUUID();
          const p = pay({
            type: "CLAIM_PAYOUT",
            payer: insurer.id,
            from: insurer.partnerProfile?.fundingAccount ?? "INSURER",
            farmerId: f.id,
            gross: amount,
            at,
            key: `claim:${claimId}`,
            context: { claimId },
            narration: "SaloneFarm insurance",
            splits: [
              {
                type: "FARMER_WALLET",
                amountLe: amount,
                targetType: "WALLET",
                targetId: f.wallet,
                to: f.phone,
                network: f.provider,
                credit: walletCredit(f),
              },
            ],
          });
          rows.claim.push({
            id: claimId,
            ref: "",
            policyId: row.id!,
            triggerEventId: eventId,
            amountLe: amount,
            status: "PAID",
            paymentId: p.id,
            paidAt: p.done,
            createdAt: at,
          });
          if (D(amount).gte(c.sum)) Object.assign(row, { status: "CLAIMED", closedAt: at });
        }
      }
    }
  }

  // ---- Savings groups ------------------------------------------------------------------------------
  const groupNames = [
    "Wi Yon Osusu",
    "Tamaraneh Women",
    "Unity Savers",
    "Young Farmers Osusu",
    "Hope Savings Group",
    "Kakua Growers",
  ];
  const groupLast = await nextSequenceValue(tx, "group", groupNames.length);
  for (const [i, name] of groupNames.entries()) {
    const area = AREAS[i % 5]!;
    const cycleStart = plus(now, -(150 + i * 25));
    const people = farmers
      .filter((f) => f.area.code === area.code && !f.demoPick && f.joined < cycleStart)
      .slice(i > 4 ? 8 : 0, i > 4 ? 16 : 8);
    if (people.length < 4) continue;
    const id = randomUUID();
    const rotating = i % 2 === 0;
    const amount = pick([25, 40, 50]);
    const coop = people[0]!.coop!;
    rows.savingsGroup.push({
      id,
      ref: `GRP-${String(groupLast - groupNames.length + 1 + i).padStart(6, "0")}`,
      name: `${name} (demo)`,
      cooperativeId: coop.id,
      type: rotating ? "OSUSU_ROTATING" : "VSLA",
      contributionLe: amount,
      frequency: "MONTHLY",
      cycleStart,
      cycleEnd: plus(cycleStart, 365),
      createdById: coop.admin,
      createdAt: cycleStart,
    });
    const order = people.map((p, k) => ({ farmerId: p.id, payoutOrder: k + 1 }));
    for (const [k, p] of people.entries())
      rows.savingsGroupMember.push({
        groupId: id,
        farmerId: p.id,
        role: ["CHAIR", "TREASURER", "SECRETARY"][k] ?? "MEMBER",
        payoutOrder: rotating ? k + 1 : null,
        joinedAt: cycleStart,
      });
    for (let n = 1; plus(cycleStart, (n - 1) * 30.4 + 6) < now && n <= 12; n++) {
      const at = plus(cycleStart, (n - 1) * 30.4 + 4);
      let paid = 0;
      for (const p of people)
        if (chance(0.92)) {
          paid++;
          rows.groupContribution.push({
            groupId: id,
            farmerId: p.id,
            periodNo: n,
            amountLe: amount,
            method: chance(0.5) ? "MOBILE_MONEY" : "CASH_RECORDED",
            recordedById: coop.staff,
            createdAt: at,
          });
        }
      const who = rotating ? rotatingRecipient(order, n) : null;
      if (who && paid)
        rows.groupPayout.push({
          groupId: id,
          farmerId: who.farmerId,
          periodNo: n,
          amountLe: paid * amount,
          method: "MOBILE_MONEY",
          recordedById: coop.staff,
          createdAt: plus(at, 1),
        });
    }
  }

  // ---- Market orders -------------------------------------------------------------------------------
  const products = await tx.marketProduct.findMany({
    where: { status: "ACTIVE" },
    include: { seller: true },
  });
  const shoppers = [];
  for (let i = 0; i < 14; i++)
    shoppers.push(
      await user(
        `+2327610${String(i + 1).padStart(4, "0")}`,
        `${pick(i % 3 ? FEMALE : MALE)} ${pick(SURNAMES)}`,
      ),
    );
  const total = products.length ? 170 : 0;
  const orderLast = total ? await nextSequenceValue(tx, "market_order", total) : 0;
  const checkoutLast = total ? await nextSequenceValue(tx, "market_checkout", total) : 0;
  const sold = new Map<string, Prisma.Decimal>();
  const orderDates = Array.from({ length: total }, () => plus(start, 60 + 304 * rnd() ** 0.6)).sort(
    (a, b) => +a - +b,
  );
  for (const [i, at] of orderDates.entries()) {
    const product = pick(products);
    const lines = [
      product,
      ...(chance(0.3)
        ? [pick(products.filter((p) => p.sellerId === product.sellerId && p.id !== product.id))]
        : []),
    ].filter(Boolean);
    const who = pick(shoppers);
    const delivery = product.seller.deliversTo.length > 0 && chance(0.35);
    const fee = delivery ? (product.seller.deliveryFeeLe ?? zero()) : zero();
    const items = lines.map((p) => ({ p, qty: p.minOrderQty.mul(int(1, 4)) }));
    const subtotal = items.reduce((s, x) => s.plus(x.p.priceLe.mul(x.qty)), zero());
    const status = weighted([
      ["COMPLETED", 84],
      ["CANCELLED", 6],
      ["EXPIRED", 7],
      ["REFUNDED", 3],
    ] as const);
    const done = status === "COMPLETED";
    const id = randomUUID();
    const online = status === "EXPIRED" || status === "REFUNDED" || chance(0.55);
    const paidAt =
      status === "EXPIRED" || status === "CANCELLED" ? null : online ? plus(at, 0.01) : plus(at, 2);
    const closedAt = plus(at, status === "EXPIRED" ? 0.05 : 2);
    const n = String(orderLast - total + 1 + i).padStart(6, "0");
    rows.marketOrder.push({
      id,
      ref: `MKT-${n}`,
      groupRef: `CHK-${String(checkoutLast - total + 1 + i).padStart(6, "0")}`,
      sellerId: product.sellerId,
      customerId: who.id,
      customerName: who.name ?? "Customer",
      customerPhone: who.phone,
      status,
      fulfilment: delivery ? "DELIVERY" : "PICKUP",
      deliveryDistrictId: delivery ? product.seller.deliversTo[0] : null,
      deliveryAddress: delivery ? "12 Demo Street" : null,
      payMethod: online ? "TENKIPAY" : "CASH_ON_PICKUP",
      subtotalLe: subtotal,
      deliveryFeeLe: fee,
      totalLe: subtotal.plus(fee),
      pickupCodeHash: "demo",
      idempotencyKey: `demo-history:${id}`,
      cancelReason: status === "CANCELLED" ? "Customer changed their mind" : null,
      createdAt: at,
      paidAt,
      completedAt: done ? closedAt : null,
    });
    for (const { p, qty } of items) {
      rows.marketOrderItem.push({
        orderId: id,
        productId: p.id,
        title: p.title,
        unit: p.unit,
        priceLe: p.priceLe,
        qty,
        totalLe: p.priceLe.mul(qty),
      });
      if (!done) continue;
      sold.set(p.id, (sold.get(p.id) ?? zero()).plus(qty));
      rows.marketStockMove.push({
        productId: p.id,
        type: "SALE",
        qty: qty.neg(),
        orderId: id,
        byId: who.id,
        createdAt: closedAt,
      });
    }
    rows.marketOrderEvent.push({
      orderId: id,
      status: online ? "PENDING_PAYMENT" : "PLACED",
      createdAt: at,
    });
    if (online && paidAt)
      rows.marketOrderEvent.push({ orderId: id, status: "PAID", createdAt: paidAt });
    rows.marketOrderEvent.push({ orderId: id, status, createdAt: closedAt });
  }
  // What was sold had been put in stock before, so today's stock stays what it was.
  for (const [productId, qty] of sold)
    rows.marketStockMove.push({
      productId,
      type: "ADJUST",
      qty,
      note: "Earlier stock (demo history)",
      byId: platformAdmin,
      createdAt: plus(start, 55),
    });

  // ---- USSD and text messages ----------------------------------------------------------------------
  const paths: [string[], number][] = [
    [["main", "balance"], 30],
    [["main", "savings"], 18],
    [["main", "loans", "loanStatus"], 16],
    [["main", "sales"], 14],
    [["main", "records", "recordAmount", "recordSaved"], 12],
    [["main", "loans", "insurance"], 6],
    [["main", "prices"], 4],
  ];
  for (let i = 0; i < 760; i++) {
    const at = plus(start, 365 * rnd() ** 0.7);
    const f = pick(farmers);
    if (at < f.joined || at > plus(now, -0.02)) continue;
    const path = weighted(paths);
    const outcome = weighted([
      ["COMPLETED", 78 + ((+at - +start) / (365 * DAY)) * 14],
      ["TIMEOUT", 14],
      ["ERROR", 3],
    ] as const);
    const seen = outcome === "COMPLETED" ? path : path.slice(0, int(1, path.length));
    const ms = seen.length * int(6000, 14000);
    rows.ussdSessionLog.push({
      sessionId: `demo-history-${i}`,
      phone: f.phone,
      steps: seen.map((state, k) => ({
        state,
        input: k ? "1" : "",
        at: new Date(+at + k * 8000).toISOString(),
      })) as never,
      stepCount: seen.length,
      outcome,
      lastState: seen[seen.length - 1],
      durationMs: ms,
      createdAt: at,
      updatedAt: new Date(+at + ms),
    });
  }
  for (let i = 0; i < 140; i++) {
    const f = pick(farmers);
    const at = plus(start, 365 * rnd());
    if (at < f.joined || at > now) continue;
    const [text, handledAs] = weighted([
      [["1", "PURCHASE_ACK"], 55],
      [["BAL", "KEYWORD_BAL"], 20],
      [["LOAN", "KEYWORD_LOAN"], 10],
      [["2", "PURCHASE_DISPUTE"], 5],
      [["hello", "UNKNOWN"], 10],
    ] as const);
    rows.inboundSms.push({
      from: f.phone,
      text,
      handledAs,
      providerRef: `demo-history-${i}`,
      processedAt: at,
      receivedAt: at,
    });
  }

  // ---- Season summaries for finished seasons -------------------------------------------------------
  const thisSeason = currentSeason(now);
  const books = new Map<
    string,
    { farmerId: string; season: string; list: Prisma.FarmRecordCreateManyInput[] }
  >();
  for (const r of rows.farmRecord) {
    if (r.season === thisSeason) continue;
    const key = `${r.farmerId}:${r.season}`;
    const b = books.get(key) ?? { farmerId: r.farmerId, season: r.season, list: [] };
    b.list.push(r);
    books.set(key, b);
  }
  for (const b of books.values()) {
    const sum = (list: typeof b.list) =>
      list.reduce((s, r) => s.plus((r.amountLe ?? 0) as never), zero());
    const sales = b.list.filter((r) => r.type === "SALE");
    const costs = b.list.filter((r) => r.type !== "SALE");
    const all = sum(b.list);
    const byType: Record<string, string> = {};
    for (const r of b.list)
      byType[r.type] = D(byType[r.type] ?? 0)
        .plus((r.amountLe ?? 0) as never)
        .toFixed(2);
    rows.seasonSummary.push({
      farmerId: b.farmerId,
      season: b.season,
      totalCostLe: sum(costs),
      totalSalesLe: sum(sales),
      netLe: sum(sales).minus(sum(costs)),
      harvestKg: sales.reduce((s, r) => s.plus((r.quantity ?? 0) as never), zero()),
      recordCount: b.list.length,
      verifiedShare: all.gt(0)
        ? sum(b.list.filter((r) => r.verification === "SYSTEM_VERIFIED"))
            .div(all)
            .mul(100)
            .toDecimalPlaces(2)
        : 0,
      byType,
      generatedAt: plus(now, -30),
    });
  }

  // ---- Numbers in date order, then write -------------------------------------------------------------
  const number = async <T extends { ref: string }>(
    key: string,
    prefix: string,
    list: T[],
    when: (r: T) => Date,
  ) => {
    if (!list.length) return;
    const last = await nextSequenceValue(tx, key, list.length);
    [...list]
      .sort((a, b) => +when(a) - +when(b))
      .forEach(
        (r, i) => (r.ref = `${prefix}-${String(last - list.length + 1 + i).padStart(6, "0")}`),
      );
  };
  const created = (r: { createdAt?: Date | string }) => r.createdAt as Date;
  await number("batch", "BAT", rows.purchaseBatch, created);
  await number("purchase", "PUR", rows.purchase, (r) => r.recordedAt as Date);
  await number("payment", "PAY", rows.payment, created);
  await number("savings", "SAV", rows.savingsAccount, created);
  await number("consent", "CON", rows.consentRequest, created);
  await number("loan", "LN", rows.loan, created);
  await number("redemption", "RDM", rows.voucherRedemption, created);
  await number("policy", "POL", rows.policy, created);
  await number("claim", "CLM", rows.claim, created);

  for (const k of ORDER) {
    const list = rows[k] as unknown[];
    const table = tx[k] as unknown as { createMany(a: { data: unknown[] }): Promise<unknown> };
    for (let i = 0; i < list.length; i += 800)
      await table.createMany({ data: list.slice(i, i + 800) });
  }
  const codes = [...accounts.values()];
  for (let i = 0; i < codes.length; i += 1000)
    await tx.ledgerAccount.createMany({ data: codes.slice(i, i + 1000), skipDuplicates: true });
  const ids = new Map<string, string>();
  for (let i = 0; i < codes.length; i += 1000)
    for (const a of await tx.ledgerAccount.findMany({
      where: { code: { in: codes.slice(i, i + 1000).map((c) => c.code) } },
      select: { id: true, code: true },
    }))
      ids.set(a.code, a.id);
  const entries = journals.flatMap((j) => {
    const base = { journalId: randomUUID(), paymentId: j.paymentId, memo: j.memo, createdAt: j.at };
    return [
      { ...base, accountId: ids.get(j.debit)!, debitLe: j.amount },
      { ...base, accountId: ids.get(j.credit)!, creditLe: j.amount },
    ];
  });
  for (let i = 0; i < entries.length; i += 2000)
    await tx.ledgerEntry.createMany({ data: entries.slice(i, i + 2000) });
  console.info(
    `Demo history: ${rows.farmer.length} farmers, ${rows.purchase.length} sales, ${rows.loan.length} loans, ${rows.savingsAccount.length} savings accounts, ${rows.policy.length} policies, ${rows.pledge.length} pledges, ${rows.marketOrder.length} market orders, ${rows.ussdSessionLog.length} USSD sessions`,
  );
}
