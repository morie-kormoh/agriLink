import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Role, prisma } from "@agrilink/db";
import { getMessages } from "@agrilink/i18n";
import type { Actor } from "@agrilink/validation/permissions";
import { type Report, formatValue, niceScale } from "@/lib/analytics";
import { getPortfolio } from "@/server/credit/portfolio";
import { registerFarmer } from "@/server/farmers/service";
import { periodFor } from "@/server/analytics/period";
import { hideSmall } from "@/server/analytics/privacy";
import { moduleReport, overview } from "@/server/analytics/report";
import { MODULES, modulesFor } from "@/server/analytics/scope";
import {
  type Ref,
  addMember,
  ensureReference,
  farmerInput,
  makeOrgWithMember,
  resetDb,
} from "./helpers";

const DAY = 86_400_000;
/** Ends tomorrow, so rows made during a test are inside it. */
const year = { period: { ...periodFor("12m"), to: new Date(Date.now() + DAY) } };
let ref: Ref;
beforeAll(async () => {
  ref = await ensureReference();
});
beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const value = (r: Report, key: string) => {
  const s = r.stats.find((x) => x.key === key)!;
  return s.few ? "<5" : s.value;
};
const chart = (r: Report, key: string) => r.charts.find((c) => c.key === key)!;

/** Co-op A: 6 farmers (5 women) who each sold 100 kg. Co-op B: 2 men who sold 50 kg. */
async function world() {
  const make = async (men: number, women: number, kg: number) => {
    const { org, actor: admin } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
    const { actor: staff } = await addMember(org.id, "COOP_STAFF");
    const batch = await prisma.purchaseBatch.create({
      data: { ref: `BAT-${org.id}`, ownerOrgId: org.id, createdById: staff.userId },
    });
    const farmers = [];
    for (let i = 0; i < men + women; i++) {
      const { farmer } = await registerFarmer(
        staff,
        farmerInput(ref, {
          fullName: `Farmer ${org.id.slice(-4)} ${i}`,
          gender: i < men ? "MALE" : "FEMALE",
          clientRef: crypto.randomUUID(),
        }),
      );
      farmers.push(farmer);
      await prisma.purchase.create({
        data: {
          ref: `PUR-${farmer.id}`,
          farmerId: farmer.id,
          buyerOrgId: org.id,
          cooperativeId: org.id,
          batchId: batch.id,
          cropId: ref.cropId,
          quantity: kg,
          unitPriceLe: 4,
          grossLe: kg * 4,
          netLe: kg * 4,
          status: "PAID",
          recordedById: staff.userId,
          ackDeadline: new Date(),
        },
      });
    }
    return { org, admin, staff, farmers };
  };
  const a = await make(1, 5, 100);
  const b = await make(2, 0, 50);
  const { actor: root } = await makeOrgWithMember("PLATFORM", "SUPER_ADMIN");
  const { actor: officer } = await makeOrgWithMember("PROGRAMME", "PROGRAMME_OFFICER");
  return { a, b, root, officer };
}

describe("periods and scales", () => {
  const now = new Date("2027-03-17T10:00:00Z"); // a Wednesday
  it("have whole months, weeks from Monday, and days up to today", () => {
    const y = periodFor("12m", now);
    expect([y.buckets[0], y.buckets.at(-1), y.buckets.length]).toEqual([
      "2026-04-01",
      "2027-03-01",
      12,
    ]);
    const w = periodFor("90d", now);
    expect([w.buckets[0], w.buckets.at(-1), w.buckets.length]).toEqual([
      "2026-12-21",
      "2027-03-15",
      13,
    ]);
    const d = periodFor("30d", now);
    expect([d.buckets[0], d.buckets.at(-1), d.buckets.length]).toEqual([
      "2027-02-16",
      "2027-03-17",
      30,
    ]);
    expect(periodFor("everything", now).key).toBe("12m");
  });

  it("end on a round number", () => {
    expect(niceScale(330_534)).toMatchObject({ top: 400_000 });
    expect(niceScale(7).ticks).toEqual([0, 2, 4, 6, 8]);
    expect(niceScale(0).top).toBe(1);
    expect(formatValue(330_534.4, "le", false, true)).toBe("Le 331k");
    expect(formatValue(3, "n", true)).toBe("<5");
    expect(formatValue(null, "pct")).toBe("—");
  });
});

describe("small groups", () => {
  const cells = (...people: number[]) =>
    people.map((n, i) => ({ label: `g${i}`, values: [n * 10], people: n }));
  const hidden = (...people: number[]) =>
    hideSmall(cells(...people), true).flatMap((r, i) => (r.few ? [i] : []));
  it("hide 1–4 people, and a second group when only one would be hidden", () => {
    expect(hidden(20, 3, 9, 12)).toEqual([1, 2]);
    expect(hidden(20, 3, 4, 12)).toEqual([1, 2]);
    expect(hidden(20, 0, 9)).toEqual([]);
    expect(hideSmall(cells(20, 3), true)[1]).toEqual({ label: "g1", values: [null], few: true });
    expect(hideSmall(cells(20, 3), false)[1]).toEqual({ label: "g1", values: [30] });
  });
});

describe("KPIs", () => {
  it("match the records, for the platform and for one co-op", async () => {
    const w = await world();
    const all = await moduleReport(w.root, "farmers", year);
    expect([value(all, "farmers"), value(all, "newFarmers"), value(all, "women")]).toEqual([
      8, 8, 62.5,
    ]);
    expect(chart(all, "newFarmers").rows.at(-1)!.values).toEqual([8]);
    const mine = await moduleReport(w.b.admin, "trade", year);
    expect([value(mine, "tradeValue"), value(mine, "sellers"), value(mine, "kg")]).toEqual([
      400, 2, 100,
    ]);
    const root = await moduleReport(w.root, "trade", year);
    expect(value(root, "tradeValue")).toBe(2800);
    expect(chart(root, "tradeByBuyer").rows.map((r) => r.values[0])).toEqual([2400, 400]);
    // Yesterday's records are not in a period that starts later.
    await prisma.purchase.updateMany({ data: { recordedAt: new Date(Date.now() - 60 * DAY) } });
    const month = await moduleReport(w.root, "trade", { period: periodFor("30d") });
    expect(value(month, "purchases")).toBe(0);
    expect(
      value(await moduleReport(w.root, "trade", { period: periodFor("90d") }), "purchases"),
    ).toBe(8);
  });

  it("programme officers get totals, never a group under five", async () => {
    const w = await world();
    const r = await moduleReport(w.officer, "farmers", year);
    expect(value(r, "farmers")).toBe(8);
    // 3 men: the share of women would give them away.
    expect(value(r, "women")).toBe("<5");
    expect(chart(r, "farmersByGender").rows.every((x) => x.few && x.values[0] === null)).toBe(true);
    const trade = await moduleReport(w.officer, "trade", year);
    expect(value(trade, "tradeValue")).toBe(2800);
    expect(chart(trade, "tradeByBuyer").rows.every((x) => x.few)).toBe(true);
    expect(JSON.stringify([r, trade])).not.toContain(w.a.farmers[0]!.fullName);
  });

  it("use the lender's portfolio definitions", async () => {
    const w = await world();
    const { org: bank, actor: lender } = await makeOrgWithMember("LENDER", "LENDER_ADMIN");
    const product = await prisma.loanProduct.create({
      data: {
        lenderOrgId: bank.id,
        name: "Input loan",
        purpose: "INPUTS",
        minAmountLe: 100,
        firstCycleMaxLe: 1000,
        maxAmountLe: 2000,
        flatFeePct: 10,
        minBand: "FAIR",
        maxDebtToIncomePct: 40,
        maxRepaymentPctPerSale: 50,
      },
    });
    const loan = (i: number, status: "REPAID" | "REPAYING" | "LATE", repaid: number, due: number) =>
      prisma.loan.create({
        data: {
          ref: `LN-${i}`,
          farmerId: w.a.farmers[i]!.id,
          productId: product.id,
          lenderOrgId: bank.id,
          status,
          requestedLe: 500,
          approvedLe: 500,
          totalDueLe: 550,
          repaidLe: repaid,
          season: "2027-MAIN",
          disbursedAt: new Date(Date.now() - 100 * DAY),
          dueDate: new Date(Date.now() + due * DAY),
          appliedVia: "FARMER_APPLICATION",
        },
      });
    await loan(0, "REPAID", 550, -20);
    await loan(1, "REPAYING", 150, 30);
    await loan(2, "LATE", 100, -45);
    await loan(3, "LATE", 0, -95);
    const r = await moduleReport(lender, "credit", year);
    const { total } = await getPortfolio(lender);
    expect(value(r, "lent")).toBe(Number(total.disbursedLe));
    expect(value(r, "outstanding")).toBe(Number(total.outstandingLe));
    expect(value(r, "repaymentRate")).toBeCloseTo(total.repaymentRatePct!, 0);
    expect(value(r, "par30")).toBeCloseTo(total.par30Pct!, 0);
    expect(value(r, "par90")).toBeCloseTo(total.par90Pct!, 0);
    // The co-op's four borrowers are too few for totals.
    expect(value(await moduleReport(w.a.admin, "credit", year), "lent")).toBe("<5");
  });
});

describe("access", () => {
  it("runs every subject a role may see, refuses the others, and every label has a text", async () => {
    const w = await world();
    const known = getMessages("en") as unknown as Record<string, Record<string, unknown>>;
    const text = (key: string) =>
      key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], known);
    const roles: [Role, Parameters<typeof makeOrgWithMember>[0]][] = [
      ["BUYER_ADMIN", "BUYER"],
      ["LENDER_ADMIN", "LENDER"],
      ["AGRO_DEALER", "AGRO_DEALER"],
      ["INSURER", "INSURER"],
      ["FUNDING_PARTNER", "CROWDFUND_PARTNER"],
      ["AGENT", "COOPERATIVE"],
    ];
    const actors: Actor[] = [w.root, w.officer, w.a.admin];
    for (const [role, type] of roles) actors.push((await makeOrgWithMember(type, role)).actor);
    for (const actor of actors) {
      const allowed = modulesFor(actor);
      expect(allowed.length).toBeGreaterThan(0);
      expect(await overview(actor, year)).toHaveLength(allowed.length);
      for (const m of MODULES) {
        if (!allowed.includes(m)) {
          await expect(moduleReport(actor, m, year)).rejects.toThrow();
          continue;
        }
        const r = await moduleReport(actor, m, { ...year, districtId: ref.districtId });
        expect(text(`analytics.m.${m}`)).toBeTypeOf("string");
        for (const s of r.stats) expect(text(`analytics.s.${s.key}`), s.key).toBeTypeOf("string");
        for (const c of r.charts) {
          expect(text(`analytics.c.${c.key}`), c.key).toBeTypeOf("string");
          for (const l of [...c.series, ...c.rows.map((x) => x.label)])
            if (typeof l !== "string") expect(text(l.t), l.t).toBeTypeOf("string");
        }
      }
    }
    for (const actor of [w.a.staff, { ...w.a.admin, role: "FARMER" as const }])
      await expect(overview(actor, year)).rejects.toThrow();
  });

  it("an organisation without records sees nothing of the others", async () => {
    await world();
    const { actor } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
    for (const m of modulesFor(actor)) {
      const r = await moduleReport(actor, m, year);
      expect(
        r.stats.every((s) => !s.value && !s.few),
        m,
      ).toBe(true);
      expect(
        r.charts.every((c) => c.rows.every((x) => x.values.every((v) => !v))),
        m,
      ).toBe(true);
    }
  });
});
