/**
 * SaloneFarm seed.
 *  - Reference data (always): regions, districts, chiefdoms, crops.
 *  - Demo data (skipped in production unless SEED_DEMO=1): platform admin, cooperatives,
 *    partner organisations, staff/agents and 60 demo farmers.
 *
 * Run: pnpm db:seed   (idempotent — safe to run again)
 */
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { createPrismaClient } from "../src/client";
import { nextFarmerId, nextSequenceValue } from "../src/sequence";
import { Prisma } from "../src/generated/prisma/client";
import type { Gender, MobileMoneyProvider, OrgType, Role } from "../src/generated/prisma/enums";
import { FAQS } from "./faqs";

loadEnv({ path: path.resolve(import.meta.dirname, "../../../.env"), quiet: true });

const prisma = createPrismaClient();

// ---------------------------------------------------------------------------
// Reference data
// NOTE: Chiefdom lists are a starting point for the pilot districts (Bombali, Kenema).
// Verify against the latest Statistics Sierra Leone / NEC boundaries before go-live.
// Other districts get an "Other (not listed)" option until their lists are loaded.
// ---------------------------------------------------------------------------
const REGIONS: Record<string, { code: string; name: string }[]> = {
  "Eastern Province": [
    { code: "KAI", name: "Kailahun" },
    { code: "KEN", name: "Kenema" },
    { code: "KON", name: "Kono" },
  ],
  "Northern Province": [
    { code: "BOM", name: "Bombali" },
    { code: "FAL", name: "Falaba" },
    { code: "KOI", name: "Koinadugu" },
    { code: "TON", name: "Tonkolili" },
  ],
  "North West Province": [
    { code: "KAM", name: "Kambia" },
    { code: "KAR", name: "Karene" },
    { code: "PLK", name: "Port Loko" },
  ],
  "Southern Province": [
    { code: "BOD", name: "Bo" },
    { code: "BON", name: "Bonthe" },
    { code: "MOY", name: "Moyamba" },
    { code: "PUJ", name: "Pujehun" },
  ],
  "Western Area": [
    { code: "WAR", name: "Western Area Rural" },
    { code: "WAU", name: "Western Area Urban" },
  ],
};

const CHIEFDOMS: Record<string, string[]> = {
  BOM: [
    "Biriwa",
    "Bombali Sebora",
    "Bombali Siari",
    "Gbanti",
    "Gbendembu",
    "Libeisaygahun",
    "Magbaimba Ndohahun",
    "Makarie",
    "Mara",
    "Ngowahun",
    "Paki Masabong",
    "Safroko Limba",
    "Makeni City",
  ],
  KEN: [
    "Dama",
    "Dodo",
    "Gaura",
    "Gorama Mende",
    "Kandu Leppiama",
    "Koya",
    "Langrama",
    "Lower Bambara",
    "Malegohun",
    "Niawa",
    "Nomo",
    "Nongowa",
    "Simbaru",
    "Small Bo",
    "Tunkia",
    "Wandor",
    "Kenema City",
  ],
};
const OTHER_CHIEFDOM = "Other (not listed)";

const CROPS = [
  { code: "RICE", name: "Rice" },
  { code: "CASSAVA", name: "Cassava" },
  { code: "COCOA", name: "Cocoa" },
  { code: "COFFEE", name: "Coffee" },
  { code: "OIL_PALM", name: "Oil palm" },
  { code: "GROUNDNUT", name: "Groundnut" },
  { code: "MAIZE", name: "Maize" },
  { code: "VEGETABLES", name: "Vegetables" },
  { code: "PEPPER", name: "Pepper" },
  { code: "SWEET_POTATO", name: "Sweet potato" },
];

async function seedReferenceData() {
  for (const [regionName, districts] of Object.entries(REGIONS)) {
    const region = await prisma.region.upsert({
      where: { name: regionName },
      update: {},
      create: { name: regionName },
    });
    for (const d of districts) {
      const district = await prisma.district.upsert({
        where: { code: d.code },
        update: { name: d.name, regionId: region.id },
        create: { code: d.code, name: d.name, regionId: region.id },
      });
      const names = [...(CHIEFDOMS[d.code] ?? []), OTHER_CHIEFDOM];
      for (const name of names) {
        await prisma.chiefdom.upsert({
          where: { districtId_name: { districtId: district.id, name } },
          update: {},
          create: { districtId: district.id, name },
        });
      }
    }
  }
  for (const c of CROPS) {
    await prisma.crop.upsert({
      where: { code: c.code },
      update: { name: c.name },
      create: c,
    });
  }
  console.info(
    `Reference data: ${await prisma.district.count()} districts, ${await prisma.chiefdom.count()} chiefdoms, ${await prisma.crop.count()} crops`,
  );
}

// ---------------------------------------------------------------------------
// Demo data
// Phone numbers below are fictional demo numbers (+232 76 000 0xx / +232 77 10x xxx).
// ---------------------------------------------------------------------------
async function ensureUser(phone: string, name: string) {
  return prisma.user.upsert({
    where: { phone },
    update: {},
    create: { phone, name, phoneVerified: true },
  });
}

async function ensureOrg(type: OrgType, name: string, districtCode?: string) {
  const existing = await prisma.organization.findFirst({ where: { type, name } });
  if (existing) return existing;
  const district = districtCode
    ? await prisma.district.findUniqueOrThrow({ where: { code: districtCode } })
    : null;
  return prisma.organization.create({
    data: { type, name, districtId: district?.id ?? null },
  });
}

async function ensureMember(userId: string, orgId: string, role: Role) {
  await prisma.membership.upsert({
    where: { userId_orgId_role: { userId, orgId, role } },
    update: { active: true },
    create: { userId, orgId, role },
  });
}

const FEMALE_FIRST = [
  "Aminata",
  "Fatmata",
  "Mariama",
  "Isatu",
  "Kadiatu",
  "Hawa",
  "Adama",
  "Mabinty",
  "Zainab",
  "Jeneba",
  "Kumba",
  "Musu",
  "Salamatu",
  "Yeabu",
  "Ramatu",
  "Christiana",
];
const MALE_FIRST = [
  "Mohamed",
  "Ibrahim",
  "Abdul",
  "Alusine",
  "Sorie",
  "Foday",
  "Sahr",
  "Momoh",
  "Lansana",
  "Osman",
  "Joseph",
  "Santigie",
  "Bockarie",
  "Abu",
  "Tamba",
  "Alhaji",
];
const SURNAMES = [
  "Kamara",
  "Sesay",
  "Koroma",
  "Conteh",
  "Bangura",
  "Turay",
  "Mansaray",
  "Kanu",
  "Jalloh",
  "Fofanah",
  "Kargbo",
  "Bah",
  "Lahai",
  "Massaquoi",
  "Musa",
  "Swaray",
];
const PROVIDERS: MobileMoneyProvider[] = ["ORANGE_MONEY", "AFRIMONEY", "QMONEY"];

function pick<T>(arr: readonly T[], i: number): T {
  return arr[i % arr.length] as T;
}

async function seedDemoFarmers(opts: {
  coopId: string;
  districtCode: string;
  agentUserId: string;
  cropCodes: string[];
  count: number;
  phoneOffset: number;
}) {
  const district = await prisma.district.findUniqueOrThrow({
    where: { code: opts.districtCode },
    include: { chiefdoms: { where: { name: { not: OTHER_CHIEFDOM } } } },
  });
  const crops = await prisma.crop.findMany({ where: { code: { in: opts.cropCodes } } });
  const year = new Date().getFullYear();

  for (let i = 0; i < opts.count; i++) {
    const n = opts.phoneOffset + i;
    const phone = `+2327710${String(n).padStart(4, "0")}`;
    if (await prisma.farmer.findFirst({ where: { phone } })) continue;

    const female = i % 5 !== 1 && i % 5 !== 3; // ~60% women
    const gender: Gender = female ? "FEMALE" : "MALE";
    const first = female ? pick(FEMALE_FIRST, i) : pick(MALE_FIRST, i);
    const fullName = `${first} ${pick(SURNAMES, i * 7 + n)}`;
    const chiefdom = pick(district.chiefdoms, i);
    const crop = pick(crops, i);
    const age = 19 + ((i * 7) % 45); // spread of youth & adults
    const dob = new Date(Date.UTC(year - age, (i * 3) % 12, 1 + (i % 27)));

    await prisma.$transaction(async (tx) => {
      const agrilinkId = await nextFarmerId(tx, district.code);
      const user = await tx.user.create({
        data: { phone, name: fullName, phoneVerified: true },
      });
      await tx.farmer.create({
        data: {
          agrilinkId,
          userId: user.id,
          phone,
          fullName,
          gender,
          dateOfBirth: dob,
          hasDisability: i % 17 === 0,
          householdSize: 3 + (i % 6),
          districtId: district.id,
          chiefdomId: chiefdom.id,
          community: `${chiefdom.name} village ${1 + (i % 4)}`,
          cooperativeId: opts.coopId,
          registeredById: opts.agentUserId,
          registeredVia: "AGENT_APP",
          kycTier: i % 4 === 0 ? 2 : 1,
          wallets: {
            create: {
              provider: pick(PROVIDERS, i),
              msisdn: phone,
              isPrimary: true,
              verified: i % 4 === 0,
              accountName: i % 4 === 0 ? fullName : null,
            },
          },
          plots: {
            create: {
              name: "Main farm",
              sizeAcres: new Prisma.Decimal((1 + (i % 5) * 0.5).toFixed(2)),
              tenure: pick(["FAMILY", "OWNED", "RENTED", "COMMUNITY"] as const, i),
              cropCycles: {
                create: {
                  cropId: crop.id,
                  season: `${year}-MAIN`,
                },
              },
            },
          },
        },
      });
    });
  }
}

/** Modules 06–08: the demo bank is lender and savings custodian; one verified agro-dealer with a catalogue. */
async function seedFinance(lenderId: string, dealerOrgId: string) {
  await prisma.financialInstitution.upsert({
    where: { orgId: lenderId },
    update: {},
    create: {
      orgId: lenderId,
      licenceNo: "BSL/CB/0000 (demo)",
      fundingProvider: "ORANGE_MONEY",
      fundingAccount: "+23276900001",
      collectionAccount: "+23276900002",
      savingsAccount: "+23276900003",
      approvalThresholdLe: 2500,
    },
  });
  const product = async (
    name: string,
    data: Omit<Prisma.SavingsProductUncheckedCreateInput, "name" | "custodianOrgId">,
  ) =>
    (await prisma.savingsProduct.findFirst({ where: { name, custodianOrgId: lenderId } })) ??
    prisma.savingsProduct.create({ data: { name, custodianOrgId: lenderId, ...data } });
  await product("Harvest Lock", {
    type: "HARVEST_LOCK",
    defaultPct: 15,
    minPct: 5,
    maxPct: 40,
    releaseRule: "SEASON_START",
    releaseMonthDay: "04-01",
    earlyWithdrawalAllowed: true,
    earlyWithdrawalFeePct: 2,
    interestNote: "No interest in the demo. A real custodian discloses its rate here.",
  });
  await product("Savings goal", {
    type: "GOAL",
    defaultPct: 10,
    minPct: 5,
    maxPct: 30,
    releaseRule: "GOAL_REACHED",
    earlyWithdrawalAllowed: true,
    earlyWithdrawalFeePct: 2,
  });

  const bom = await prisma.district.findUniqueOrThrow({ where: { code: "BOM" } });
  const shop = await prisma.agroDealer.upsert({
    where: { orgId: dealerOrgId },
    update: {},
    create: {
      orgId: dealerOrgId,
      districtId: bom.id,
      payoutMsisdn: "+23276555100",
      payoutProvider: "ORANGE_MONEY",
      verified: true,
      verifiedAt: new Date(),
    },
  });
  const items: [string, string, string, number][] = [
    ["NPK 15-15-15 (50 kg)", "FERTILISER", "bag", 350],
    ["Urea (50 kg)", "FERTILISER", "bag", 320],
    ["NERICA rice seed (10 kg)", "SEED", "bag", 120],
    ["Groundnut seed (5 kg)", "SEED", "bag", 90],
    ["Herbicide (1 L)", "AGROCHEM", "bottle", 75],
    ["Cutlass", "TOOLS", "each", 45],
  ];
  for (const [name, category, unit, price] of items) {
    if (!(await prisma.dealerItem.findFirst({ where: { dealerId: shop.id, name } }))) {
      await prisma.dealerItem.create({
        data: { dealerId: shop.id, name, category, unit, unitPriceLe: price },
      });
    }
  }
  if (!(await prisma.loanProduct.findFirst({ where: { lenderOrgId: lenderId } }))) {
    await prisma.loanProduct.create({
      data: {
        lenderOrgId: lenderId,
        name: "Rice & groundnut input loan",
        description:
          "Seed and fertiliser for the main season, repaid from your harvest sales through SaloneFarm.",
        purpose: "INPUTS",
        minAmountLe: 300,
        firstCycleMaxLe: 1000,
        maxAmountLe: 3000,
        graduationPct: 50,
        flatFeePct: 8,
        minBand: "FAIR",
        maxDebtToIncomePct: 40,
        maxRepaymentPctPerSale: 50,
        voucherValidDays: 60,
        allowedCategories: ["SEED", "FERTILISER", "AGROCHEM"],
        eligibleDealerIds: [shop.id],
      },
    });
  }
}

async function seedDemoData() {
  const platform = await ensureOrg("PLATFORM", "SaloneFarm");
  const admin = await ensureUser("+23276000001", "SaloneFarm Admin");
  await ensureMember(admin.id, platform.id, "SUPER_ADMIN");

  const coopBom = await ensureOrg("COOPERATIVE", "Bombali Rice Farmers Cooperative", "BOM");
  const coopKen = await ensureOrg("COOPERATIVE", "Kenema Cocoa Growers Cooperative", "KEN");

  const coopAdminBom = await ensureUser("+23276000002", "Isatu Kamara");
  await ensureMember(coopAdminBom.id, coopBom.id, "COOP_ADMIN");
  const coopAdminKen = await ensureUser("+23276000003", "Sahr Lebbie");
  await ensureMember(coopAdminKen.id, coopKen.id, "COOP_ADMIN");
  const coopStaffBom = await ensureUser("+23276000004", "Mohamed Turay");
  await ensureMember(coopStaffBom.id, coopBom.id, "COOP_STAFF");

  const agentBom = await ensureUser("+23276000010", "Fatmata Sesay (Agent)");
  await ensureMember(agentBom.id, coopBom.id, "AGENT");
  const agentKen = await ensureUser("+23276000011", "Tamba Fayia (Agent)");
  await ensureMember(agentKen.id, coopKen.id, "AGENT");

  // Partner organisations used by later modules
  const buyer = await ensureOrg("BUYER", "Salone Grains Aggregators Ltd", "BOM");
  await ensureMember((await ensureUser("+23276000020", "Abu Conteh")).id, buyer.id, "BUYER_ADMIN");
  await ensureMember((await ensureUser("+23276000021", "Ramatu Kanu")).id, buyer.id, "BUYER_STAFF");
  const lender = await ensureOrg("LENDER", "Rokel Community Bank (demo)", "BOM");
  await ensureMember(
    (await ensureUser("+23276000030", "Mabinty Kargbo")).id,
    lender.id,
    "LENDER_ADMIN",
  );
  await ensureMember(
    (await ensureUser("+23276000031", "Ibrahim Koroma")).id,
    lender.id,
    "LENDER_OFFICER",
  );
  const dealer = await ensureOrg("AGRO_DEALER", "Makeni Agro Inputs (demo)", "BOM");
  await ensureMember(
    (await ensureUser("+23276000040", "Osman Bangura")).id,
    dealer.id,
    "AGRO_DEALER",
  );
  await seedFinance(lender.id, dealer.id);
  const programme = await ensureOrg("PROGRAMME", "District Agriculture Office (demo)", "BOM");
  await ensureMember(
    (await ensureUser("+23276000050", "Hawa Mansaray")).id,
    programme.id,
    "PROGRAMME_OFFICER",
  );
  // Module 12: made-up partners. The "licence" is a demo value, not a real one.
  for (const [type, name, phone, person, role] of [
    ["INSURER", "Salone Demo Insurance", "+23276000070", "Kadiatu Bah", "INSURER"],
    ["CROWDFUND_PARTNER", "FundSalone (demo)", "+23276000071", "Samuel Cole", "FUNDING_PARTNER"],
  ] as const) {
    const org = await ensureOrg(type, name, "BOM");
    await ensureMember((await ensureUser(phone, person)).id, org.id, role);
    await prisma.partnerProfile.upsert({
      where: { orgId: org.id },
      update: {},
      create: {
        orgId: org.id,
        licenceNo: "DEMO-NOT-A-LICENCE",
        licenceVerifiedAt: new Date(),
        ...(type === "INSURER"
          ? { fundingProvider: "ORANGE_MONEY", fundingAccount: "+23276888000" }
          : {}),
      },
    });
  }

  await seedDemoFarmers({
    coopId: coopBom.id,
    districtCode: "BOM",
    agentUserId: agentBom.id,
    cropCodes: ["RICE", "GROUNDNUT", "CASSAVA"],
    count: 30,
    phoneOffset: 1,
  });
  await seedDemoFarmers({
    coopId: coopKen.id,
    districtCode: "KEN",
    agentUserId: agentKen.id,
    cropCodes: ["COCOA", "COFFEE", "OIL_PALM"],
    count: 30,
    phoneOffset: 101,
  });

  console.info(
    `Demo data: ${await prisma.organization.count()} orgs, ${await prisma.user.count()} users, ${await prisma.farmer.count()} farmers`,
  );
  console.info("Demo logins (OTP is printed in the web server console in development):");
  console.info(
    "  +23276000001 Super admin · +23276000002 Bombali co-op admin · +23276000010 Bombali agent",
  );
  console.info(
    "  +23276000030 Lender admin · +23276000031 Loan officer · +23276000040 Agro-dealer",
  );
  console.info("  +23276000070 Insurer · +23276000071 Crowdfunding partner");
  console.info("  +23277100001 Demo farmer (Aminata) · +23276000060 Market customer (Hawa)");
}

// ---------------------------------------------------------------------------
// SaloneFarm Market (module 14): three open shops with stock, a demo customer and a few past orders.
// Co-op opening stock is dummy data; in the app, co-op stock can only come from paid purchase batches.
// ---------------------------------------------------------------------------
type SeedProduct = {
  title: string;
  category: string;
  unit: string;
  unitSizeKg?: number;
  price: number;
  stock: number;
  min?: number;
  crop?: string;
  grade?: string;
  description: string;
};

async function ensureShop(
  orgId: string,
  kind: "COOPERATIVE" | "AGRO_DEALER",
  data: {
    slug: string;
    displayName: string;
    about: string;
    districtCode: string;
    pickupAddress: string;
    phone: string;
    deliversTo: string[];
    deliveryFeeLe: number | null;
  },
) {
  const district = await prisma.district.findUniqueOrThrow({ where: { code: data.districtCode } });
  const deliver = await prisma.district.findMany({ where: { code: { in: data.deliversTo } } });
  const fields = {
    displayName: data.displayName,
    about: data.about,
    districtId: district.id,
    pickupAddress: data.pickupAddress,
    pickupHours: "Mon–Sat 8:00–17:00",
    phone: data.phone,
    deliversTo: deliver.map((d) => d.id),
    deliveryFeeLe: data.deliveryFeeLe == null ? null : new Prisma.Decimal(data.deliveryFeeLe),
    acceptsCash: true,
    status: "ACTIVE" as const,
    approvedAt: new Date(),
    approvedById: "seed",
  };
  return prisma.marketSeller.upsert({
    where: { orgId },
    update: fields,
    create: { orgId, kind, slug: data.slug, ...fields },
  });
}

async function ensureProducts(
  shop: { id: string; slug: string; orgId: string },
  createdById: string,
  items: SeedProduct[],
) {
  const out = [];
  for (const it of items) {
    const category = await prisma.marketCategory.findUnique({ where: { slug: it.category } });
    if (!category)
      throw new Error(`Market category ${it.category} is missing: run the migrations first.`);
    const crop = it.crop ? await prisma.crop.findUnique({ where: { code: it.crop } }) : null;
    const slug = `${shop.slug}-${it.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")}`.slice(0, 80);
    // Where co-op produce "came from": the co-op's seeded farmers who grow that crop.
    let sourceSummary: Prisma.InputJsonValue | undefined;
    if (crop && category.kind === "PRODUCE") {
      const farmers = await prisma.farmer.findMany({
        where: {
          cooperativeId: shop.orgId,
          plots: { some: { cropCycles: { some: { cropId: crop.id } } } },
        },
        select: { district: { select: { name: true } } },
      });
      if (farmers.length)
        sourceSummary = {
          farmers: farmers.length,
          districts: [...new Set(farmers.map((f) => f.district.name))].sort(),
          batches: [],
        };
    }
    const dealerItem =
      category.kind === "INPUT"
        ? await prisma.dealerItem.findFirst({
            where: { dealer: { orgId: shop.orgId }, name: it.title },
          })
        : null;
    const data = {
      categoryId: category.id,
      kind: category.kind,
      title: it.title,
      description: it.description,
      unit: it.unit,
      unitSizeKg: it.unitSizeKg != null ? new Prisma.Decimal(it.unitSizeKg) : null,
      priceLe: new Prisma.Decimal(it.price),
      minOrderQty: new Prisma.Decimal(it.min ?? 1),
      cropId: crop?.id ?? null,
      grade: it.grade ?? null,
      status: "ACTIVE" as const,
      hiddenReason: null,
      ...(sourceSummary ? { sourceSummary } : {}),
    };
    const existing = await prisma.marketProduct.findUnique({ where: { slug } });
    const product = existing
      ? await prisma.marketProduct.update({ where: { id: existing.id }, data })
      : await prisma.marketProduct.create({
          data: {
            ...data,
            sellerId: shop.id,
            slug,
            stockQty: it.stock,
            createdById,
            dealerItemId:
              dealerItem &&
              !(await prisma.marketProduct.findUnique({ where: { dealerItemId: dealerItem.id } }))
                ? dealerItem.id
                : null,
            stockMoves: {
              create: {
                type: category.kind === "PRODUCE" ? "ADJUST" : "RESTOCK",
                qty: it.stock,
                note: "Opening stock (seed data)",
                byId: createdById,
              },
            },
          },
        });
    out.push(product);
  }
  return out;
}

async function seedMarket() {
  if (!(await prisma.marketCategory.count())) {
    console.info("Market: skipped (no categories: apply migration 20261201120000_market first).");
    return;
  }
  const coopBom = await prisma.organization.findFirstOrThrow({
    where: { type: "COOPERATIVE", name: "Bombali Rice Farmers Cooperative" },
  });
  const coopKen = await prisma.organization.findFirstOrThrow({
    where: { type: "COOPERATIVE", name: "Kenema Cocoa Growers Cooperative" },
  });
  const dealer = await prisma.organization.findFirstOrThrow({
    where: { type: "AGRO_DEALER", name: "Makeni Agro Inputs (demo)" },
  });
  const coopAdminBom = await ensureUser("+23276000002", "Isatu Kamara");
  const coopAdminKen = await ensureUser("+23276000003", "Sahr Lebbie");
  const dealerUser = await ensureUser("+23276000040", "Osman Bangura");

  const bomShop = await ensureShop(coopBom.id, "COOPERATIVE", {
    slug: "bombali-rice-coop",
    displayName: "Bombali Rice Farmers Co-op",
    about:
      "Local rice, groundnut and gari from our member farmers in Bombali, cleaned and bagged at the co-op store.",
    districtCode: "BOM",
    pickupAddress: "Co-op store, Masongbo Road, Makeni",
    phone: "+23276000002",
    deliversTo: ["BOM", "TON"],
    deliveryFeeLe: 50,
  });
  const kenShop = await ensureShop(coopKen.id, "COOPERATIVE", {
    slug: "kenema-cocoa-coop",
    displayName: "Kenema Cocoa Growers Co-op",
    about:
      "Fermented, sun-dried cocoa and coffee from smallholders around Kenema, plus red palm oil.",
    districtCode: "KEN",
    pickupAddress: "Co-op warehouse, Hangha Road, Kenema",
    phone: "+23276000003",
    deliversTo: ["KEN", "BOD"],
    deliveryFeeLe: 80,
  });
  const dealerShop = await ensureShop(dealer.id, "AGRO_DEALER", {
    slug: "makeni-agro-inputs",
    displayName: "Makeni Agro Inputs",
    about: "Certified seed, fertiliser, crop protection and tools for farmers in Bombali.",
    districtCode: "BOM",
    pickupAddress: "14 Azzolini Highway, Makeni",
    phone: "+23276000040",
    deliversTo: ["BOM"],
    deliveryFeeLe: 40,
  });

  const bom = await ensureProducts(bomShop, coopAdminBom.id, [
    {
      title: "Bombali local rice, parboiled (50 kg)",
      category: "rice",
      unit: "bag (50 kg)",
      unitSizeKg: 50,
      price: 450,
      stock: 40,
      crop: "RICE",
      grade: "A",
      description:
        "Parboiled local rice from member farmers. Cleaned, dried and bagged at the co-op store.",
    },
    {
      title: "Local rice, unpolished (25 kg)",
      category: "rice",
      unit: "bag (25 kg)",
      unitSizeKg: 25,
      price: 240,
      stock: 30,
      crop: "RICE",
      description: "Unpolished country rice, good for households and cookshops.",
    },
    {
      title: "Shelled groundnut (kg)",
      category: "groundnut",
      unit: "kg",
      unitSizeKg: 1,
      price: 18,
      stock: 600,
      min: 10,
      crop: "GROUNDNUT",
      description: "Shelled and sorted groundnut. Minimum order 10 kg.",
    },
    {
      title: "Gari, white (kg)",
      category: "cassava",
      unit: "kg",
      unitSizeKg: 1,
      price: 9,
      stock: 800,
      min: 20,
      crop: "CASSAVA",
      description: "Dry white gari processed by the co-op women's group. Minimum order 20 kg.",
    },
  ]);
  await ensureProducts(kenShop, coopAdminKen.id, [
    {
      title: "Dried cocoa beans (kg)",
      category: "cocoa",
      unit: "kg",
      unitSizeKg: 1,
      price: 55,
      stock: 1500,
      min: 50,
      crop: "COCOA",
      grade: "Grade 1",
      description: "Fermented and sun-dried cocoa beans, grade 1. Minimum order 50 kg.",
    },
    {
      title: "Robusta coffee cherries, dried (kg)",
      category: "coffee",
      unit: "kg",
      unitSizeKg: 1,
      price: 30,
      stock: 400,
      min: 25,
      crop: "COFFEE",
      description: "Sun-dried robusta coffee cherries. Minimum order 25 kg.",
    },
    {
      title: "Red palm oil (20 L)",
      category: "palm-oil",
      unit: "gallon (20 L)",
      unitSizeKg: 18,
      price: 380,
      stock: 25,
      crop: "OIL_PALM",
      description: "Fresh red palm oil in sealed 20-litre gallons.",
    },
  ]);
  const dealerItems = await ensureProducts(dealerShop, dealerUser.id, [
    {
      title: "NPK 15-15-15 (50 kg)",
      category: "fertiliser",
      unit: "bag",
      price: 350,
      stock: 60,
      description: "Balanced fertiliser for rice and groundnut. Apply at planting.",
    },
    {
      title: "Urea (50 kg)",
      category: "fertiliser",
      unit: "bag",
      price: 320,
      stock: 45,
      description: "Top-dressing for rice at tillering.",
    },
    {
      title: "NERICA rice seed (10 kg)",
      category: "seed",
      unit: "bag",
      price: 120,
      stock: 50,
      description: "Certified upland NERICA rice seed.",
    },
    {
      title: "Groundnut seed (5 kg)",
      category: "seed",
      unit: "bag",
      price: 90,
      stock: 35,
      description: "Shelled groundnut seed for the main season.",
    },
    {
      title: "Herbicide (1 L)",
      category: "crop-protection",
      unit: "bottle",
      price: 75,
      stock: 20,
      description: "Follow the label. Wear gloves and a mask when spraying.",
    },
    {
      title: "Cutlass",
      category: "tools",
      unit: "each",
      price: 45,
      stock: 40,
      description: "Forged steel cutlass with a wooden handle.",
    },
    {
      title: "Hoe",
      category: "tools",
      unit: "each",
      price: 60,
      stock: 25,
      description: "Heavy hoe for land preparation.",
    },
  ]);

  // Demo customer and some completed orders, so shop dashboards have history.
  const customer = await ensureUser("+23276000060", "Hawa Conteh");
  if (!(await prisma.marketOrder.count({ where: { customerId: customer.id } }))) {
    const past: {
      shop: typeof bomShop;
      product: (typeof bom)[number];
      qty: number;
      daysAgo: number;
    }[] = [
      { shop: bomShop, product: bom[0]!, qty: 2, daysAgo: 2 },
      { shop: dealerShop, product: dealerItems[0]!, qty: 3, daysAgo: 4 },
      { shop: bomShop, product: bom[2]!, qty: 20, daysAgo: 9 },
    ];
    for (const o of past) {
      const n = await nextSequenceValue(prisma, "market_order");
      const g = await nextSequenceValue(prisma, "market_checkout");
      const total = new Prisma.Decimal(o.product.priceLe).times(o.qty);
      const at = new Date(Date.now() - o.daysAgo * 86_400_000);
      await prisma.marketOrder.create({
        data: {
          ref: `MKT-${String(n).padStart(6, "0")}`,
          groupRef: `CHK-${String(g).padStart(6, "0")}`,
          sellerId: o.shop.id,
          customerId: customer.id,
          customerName: "Hawa Conteh",
          customerPhone: customer.phone,
          status: "COMPLETED",
          fulfilment: "PICKUP",
          payMethod: "CASH_ON_PICKUP",
          subtotalLe: total,
          totalLe: total,
          pickupCodeHash: "seed",
          idempotencyKey: `seed:${n}`,
          createdAt: at,
          paidAt: at,
          completedAt: at,
          items: {
            create: {
              productId: o.product.id,
              title: o.product.title,
              unit: o.product.unit,
              priceLe: o.product.priceLe,
              qty: o.qty,
              totalLe: total,
            },
          },
          events: {
            create: [
              { status: "PLACED", createdAt: at, note: "Cash on pickup" },
              { status: "COMPLETED", createdAt: at },
            ],
          },
        },
      });
    }
  }
  console.info(
    `Market: ${await prisma.marketSeller.count()} shops, ${await prisma.marketProduct.count({ where: { status: "ACTIVE" } })} products, ${await prisma.marketOrder.count()} orders`,
  );
}

/** Only into an empty table: what admins changed or deleted stays that way. */
async function seedFaqs() {
  if (await prisma.faqItem.count()) return;
  await prisma.faqItem.createMany({
    data: FAQS.map((f, i) => ({
      category: f.category,
      questionEn: f.en[0],
      answerEn: f.en[1],
      questionKri: f.kri[0],
      answerKri: f.kri[1],
      sort: i,
    })),
  });
}

async function main() {
  await seedReferenceData();
  await seedFaqs();
  if (process.env.NODE_ENV !== "production" || process.env.SEED_DEMO === "1") {
    await seedDemoData();
    await seedMarket();
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
