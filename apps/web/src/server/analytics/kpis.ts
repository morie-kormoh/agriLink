import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import type { Chart, Label, Stat, Unit } from "@/lib/analytics";
import { type Cell, hideSmall, tooFew } from "./privacy";
import type { ModuleKey, Scope } from "./scope";

/**
 * Every KPI of the dashboards (docs/module/11 §4), one block per module, straight from the source
 * tables. `Scope` limits the rows to what the reader may see; `people` drives the small-cell rule.
 */
const { sql } = Prisma;
type Module = (s: Scope) => {
  stats: () => Promise<Stat[]>;
  /** The first one is also shown on overviews and home pages. */
  charts: (() => Promise<Chart>)[];
};
type Raw = { k: string | null; people: number } & Record<string, number | string | null>;

const one = async <T>(q: Prisma.Sql) => (await prisma.$queryRaw<T[]>(q))[0]!;
const pct = (part: number, total: number) => (total > 0 ? (part / total) * 100 : null);

/** A number about people: hidden when it is about 1–4 of them. */
const stat = (s: Scope, key: string, unit: Unit, value: number | null, people = Infinity): Stat =>
  s.mask && tooFew(people) ? { key, unit, value: null, few: true } : { key, unit, value };
/** A share of a group: hidden when the part or the rest is 1–4 people. */
const shareStat = (s: Scope, key: string, part: number, total: number): Stat =>
  s.mask && (tooFew(part) || tooFew(total - part))
    ? { key, unit: "pct", value: null, few: true }
    : { key, unit: "pct", value: pct(part, total) };

const day = (s: Scope, column: Prisma.Sql) =>
  sql`to_char(date_trunc(${Prisma.raw(`'${s.period.bucket}'`)}, ${column}), 'YYYY-MM-DD')`;
const inPeriod = (s: Scope, column: Prisma.Sql) =>
  sql`${column} >= ${s.period.from} AND ${column} <= ${s.period.to}`;

type Meta = { unit: Unit; series?: Label[]; cols?: string[] };
const cell = (label: Label, r: Raw | undefined, cols: string[]): Cell => ({
  label,
  values: cols.map((c) => Number(r?.[c] ?? 0)),
  people: r?.people ?? 0,
});

/** One value (or several series) per day, week or month; empty periods count as zero. */
function overTime(s: Scope, key: string, rows: Raw[], kind: Chart["kind"], m: Meta): Chart {
  const by = new Map(rows.map((r) => [r.k, r]));
  const cells = s.period.buckets.map((b) => cell(b, by.get(b), m.cols ?? ["v"]));
  return { key, kind, unit: m.unit, series: m.series ?? [], rows: hideSmall(cells, s.mask) };
}
function bars(
  s: Scope,
  key: string,
  rows: Raw[],
  m: Meta & { label?: (k: string) => Label },
): Chart {
  const cells = rows.map((r) =>
    cell(r.k == null ? { t: "analytics.unknown" } : (m.label ?? String)(r.k), r, m.cols ?? ["v"]),
  );
  return {
    key,
    kind: "bars",
    unit: m.unit,
    series: m.series ?? [],
    rows: hideSmall(cells, s.mask),
  };
}
const query = (q: Prisma.Sql) => prisma.$queryRaw<Raw[]>(q);
const keyed = (prefix: string) => (k: string) => ({ t: `${prefix}.${k}` });
/** Fixed order (score bands, statuses), with the empty ones. */
const ordered = (rows: Raw[], keys: string[]): Raw[] =>
  keys.map((k) => rows.find((r) => r.k === k) ?? { k, people: 0, v: 0 });

const YOUTH = sql`(f."dateOfBirth" > now() - interval '36 years' AND f."dateOfBirth" <= now() - interval '18 years')`;

const farmers: Module = (s) => {
  const from = sql`FROM "Farmer" f WHERE f.status <> 'INACTIVE' AND ${s.farmer_f} AND ${s.district_f}`;
  return {
    stats: async () => {
      const r = await one<Record<string, number>>(sql`
        SELECT count(*)::int total, count(*) FILTER (WHERE f.gender = 'FEMALE')::int women,
          count(*) FILTER (WHERE ${YOUTH})::int youth, count(*) FILTER (WHERE f."hasDisability")::int disability,
          count(*) FILTER (WHERE ${inPeriod(s, sql`f."createdAt"`)})::int fresh,
          count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Payment" pay JOIN "PaymentSplit" x ON x."paymentId" = pay.id
            WHERE pay."farmerId" = f.id AND x.type = 'FARMER_WALLET' AND x.status = 'SUCCESS'))::int paid
        ${from}`);
      const total = r.total!;
      return [
        stat(s, "farmers", "n", total, total),
        stat(s, "newFarmers", "n", r.fresh!, r.fresh),
        shareStat(s, "women", r.women!, total),
        shareStat(s, "youth", r.youth!, total),
        stat(s, "disability", "n", r.disability!, r.disability),
        shareStat(s, "paidDigitally", r.paid!, total),
      ];
    },
    charts: [
      async () =>
        overTime(
          s,
          "newFarmers",
          await query(sql`SELECT ${day(s, sql`f."createdAt"`)} k, count(*)::int v, count(*)::int people
            ${from} AND ${inPeriod(s, sql`f."createdAt"`)} GROUP BY 1`),
          "time",
          { unit: "n" },
        ),
      async () =>
        bars(
          s,
          "farmersByDistrict",
          await query(sql`SELECT d.name k, count(*)::int v, count(*)::int people FROM "Farmer" f
            JOIN "District" d ON d.id = f."districtId"
            WHERE f.status <> 'INACTIVE' AND ${s.farmer_f} AND ${s.district_f} GROUP BY 1 ORDER BY 2 DESC LIMIT 16`),
          { unit: "n" },
        ),
      async () =>
        bars(
          s,
          "farmersByGender",
          await query(
            sql`SELECT f.gender::text k, count(*)::int v, count(*)::int people ${from} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("gender") },
        ),
      async () =>
        bars(
          s,
          "farmersByAge",
          ordered(
            await query(sql`SELECT CASE WHEN f."dateOfBirth" IS NULL THEN 'unknown'
                WHEN f."dateOfBirth" > now() - interval '36 years' THEN '18_35'
                WHEN f."dateOfBirth" > now() - interval '56 years' THEN '36_55' ELSE '56_up' END k,
              count(*)::int v, count(*)::int people ${from} GROUP BY 1`),
            ["18_35", "36_55", "56_up", "unknown"],
          ),
          { unit: "n", label: keyed("analytics.age") },
        ),
      async () =>
        bars(
          s,
          "farmersByCrop",
          await query(sql`SELECT cr.name k, count(DISTINCT f.id)::int v, count(DISTINCT f.id)::int people FROM "Farmer" f
            JOIN "FarmPlot" fp ON fp."farmerId" = f.id JOIN "CropCycle" cc ON cc."plotId" = fp.id
            JOIN "Crop" cr ON cr.id = cc."cropId"
            WHERE f.status <> 'INACTIVE' AND ${s.farmer_f} AND ${s.district_f} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
          { unit: "n" },
        ),
      async () =>
        bars(
          s,
          "farmersByChannel",
          await query(
            sql`SELECT f."registeredVia"::text k, count(*)::int v, count(*)::int people ${from} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("analytics.via") },
        ),
    ],
  };
};

const trade: Module = (s) => {
  const from = sql`FROM "Purchase" p JOIN "Farmer" f ON f.id = p."farmerId"`;
  const where = sql`WHERE ${s.purchase_p} AND ${s.district_f} AND ${inPeriod(s, sql`p."recordedAt"`)}`;
  const live = sql`p.status <> 'CANCELLED'`;
  const people = sql`count(DISTINCT p."farmerId")::int people`;
  return {
    stats: async () => {
      const r = await one<Record<string, number>>(sql`
        SELECT count(*)::int n, coalesce(sum(p."netLe"), 0)::float8 v, ${people},
          coalesce(sum(CASE lower(p.unit) WHEN 'kg' THEN p.quantity WHEN 'tonne' THEN p.quantity * 1000 END), 0)::float8 kg,
          count(*) FILTER (WHERE p."disputedAt" IS NOT NULL)::int disputed,
          count(*) FILTER (WHERE p."disputedAt" IS NOT NULL AND p."disputeResolvedAt" IS NULL)::int open
        ${from} ${where} AND ${live}`);
      return [
        stat(s, "tradeValue", "le", r.v!, r.people),
        stat(s, "purchases", "n", r.n!, r.people),
        stat(s, "sellers", "n", r.people!, r.people),
        stat(s, "kg", "n", r.kg!, r.people),
        stat(s, "disputedShare", "pct", pct(r.disputed!, r.n!), r.people),
        ...(s.mask ? [] : [stat(s, "openDisputes", "n", r.open!)]),
      ];
    },
    charts: [
      async () =>
        overTime(
          s,
          "tradeValue",
          await query(
            sql`SELECT ${day(s, sql`p."recordedAt"`)} k, sum(p."netLe")::float8 v, ${people} ${from} ${where} AND ${live} GROUP BY 1`,
          ),
          "time",
          { unit: "le" },
        ),
      async () =>
        bars(
          s,
          "tradeByCrop",
          await query(sql`SELECT cr.name k, sum(p."netLe")::float8 v, ${people} ${from}
            JOIN "Crop" cr ON cr.id = p."cropId" ${where} AND ${live} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
          { unit: "le" },
        ),
      async () =>
        s.platform
          ? bars(
              s,
              "tradeByBuyer",
              await query(sql`SELECT o.name k, sum(p."netLe")::float8 v, ${people} ${from}
                JOIN "Organization" o ON o.id = p."buyerOrgId" ${where} AND ${live} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
              { unit: "le" },
            )
          : bars(
              s,
              "tradeByDistrict",
              await query(sql`SELECT d.name k, sum(p."netLe")::float8 v, ${people} ${from}
                JOIN "District" d ON d.id = f."districtId" ${where} AND ${live} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
              { unit: "le" },
            ),
      async () =>
        bars(
          s,
          "purchasesByStatus",
          await query(
            sql`SELECT p.status::text k, count(*)::int v, ${people} ${from} ${where} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("purchaseStatus") },
        ),
      async () =>
        bars(
          s,
          "tradeByGender",
          await query(
            sql`SELECT f.gender::text k, sum(p."netLe")::float8 v, ${people} ${from} ${where} AND ${live} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "le", label: keyed("gender") },
        ),
    ],
  };
};

const SPLITS = ["FARMER_WALLET", "LOAN_REPAYMENT", "SAVINGS", "COOP_DUES", "INSURANCE_PREMIUM"];

const payments: Module = (s) => {
  const from = sql`FROM "Payment" pay LEFT JOIN "Farmer" f ON f.id = pay."farmerId"`;
  const where = sql`WHERE ${s.payment_pay} AND ${s.district_f} AND ${inPeriod(s, sql`pay."createdAt"`)}`;
  const people = sql`count(DISTINCT pay."farmerId")::int people`;
  return {
    stats: async () => {
      const [r, share] = await Promise.all([
        one<Record<string, number>>(sql`
          SELECT count(*) FILTER (WHERE pay.status = 'SUCCESS')::int ok,
            count(*) FILTER (WHERE pay.status IN ('SUCCESS', 'PARTIAL', 'FAILED'))::int done,
            count(*) FILTER (WHERE pay.status IN ('PARTIAL', 'FAILED'))::int failed, ${people},
            coalesce(sum((SELECT sum(x."amountLe") FROM "PaymentSplit" x
              WHERE x."paymentId" = pay.id AND x.type = 'FARMER_WALLET' AND x.status = 'SUCCESS')), 0)::float8 paid,
            (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM pay."completedAt" - p."approvedAt") / 60)
              FILTER (WHERE pay.status = 'SUCCESS' AND p."approvedAt" IS NOT NULL))::float8 minutes
          ${from} LEFT JOIN "Purchase" p ON p.id = pay."purchaseId" ${where}`),
        one<Record<string, number>>(sql`
          SELECT coalesce(sum(p."netLe") FILTER (WHERE p.status = 'PAID'), 0)::float8 paid, coalesce(sum(p."netLe"), 0)::float8 total
          FROM "Purchase" p JOIN "Farmer" f ON f.id = p."farmerId"
          WHERE ${s.purchase_p} AND ${s.district_f} AND p.status <> 'CANCELLED' AND ${inPeriod(s, sql`p."recordedAt"`)}`),
      ]);
      return [
        stat(s, "paidToFarmers", "le", r.paid!, r.people),
        stat(s, "payments", "n", r.ok!, r.people),
        stat(s, "successRate", "pct", pct(r.ok!, r.done!), r.people),
        stat(s, "timeToPay", "min", r.minutes ?? null, r.people),
        stat(s, "digitalShare", "pct", pct(share.paid!, share.total!), r.people),
        ...(s.mask ? [] : [stat(s, "failedPayments", "n", r.failed!)]),
      ];
    },
    charts: [
      async () =>
        overTime(
          s,
          "whereMoneyWent",
          await query(sql`SELECT ${day(s, sql`pay."createdAt"`)} k, ${people}, ${Prisma.join(
            SPLITS.map(
              (t) =>
                sql`coalesce(sum(x."amountLe") FILTER (WHERE x.type::text = ${t}), 0)::float8 AS ${Prisma.raw(`"${t}"`)}`,
            ),
          )} ${from} JOIN "PaymentSplit" x ON x."paymentId" = pay.id AND x.status = 'SUCCESS'
            ${where} AND pay.type = 'BUYER_TO_FARMER' GROUP BY 1`),
          "stack",
          { unit: "le", cols: SPLITS, series: SPLITS.map(keyed("analytics.split")) },
        ),
      async () =>
        bars(
          s,
          "paymentsByType",
          await query(sql`SELECT pay.type::text k, sum(pay."grossLe")::float8 v, ${people} ${from} ${where}
            AND pay.status = 'SUCCESS' GROUP BY 1 ORDER BY 2 DESC`),
          { unit: "le", label: keyed("analytics.payType") },
        ),
      async () =>
        bars(
          s,
          "paymentsByNetwork",
          await query(sql`SELECT i.network::text k, sum(i."amountLe")::float8 v, ${people} ${from}
            JOIN "PaymentSplit" x ON x."paymentId" = pay.id AND x.type = 'FARMER_WALLET' AND x.status = 'SUCCESS'
            JOIN "ProviderInstruction" i ON i."splitId" = x.id ${where} GROUP BY 1 ORDER BY 2 DESC`),
          { unit: "le", label: keyed("providers") },
        ),
      async () =>
        bars(
          s,
          "paymentsByStatus",
          await query(
            sql`SELECT pay.status::text k, count(*)::int v, ${people} ${from} ${where} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("paymentStatus") },
        ),
    ],
  };
};

const savings: Module = (s) => {
  const accounts = sql`FROM "SavingsAccount" a JOIN "SavingsProduct" sp ON sp.id = a."productId"
    JOIN "Farmer" f ON f.id = a."farmerId" WHERE ${s.savings_f_sp} AND ${s.district_f}`;
  const moves = sql`FROM "SavingsTransaction" x JOIN "SavingsAccount" a ON a.id = x."accountId"
    JOIN "SavingsProduct" sp ON sp.id = a."productId" JOIN "Farmer" f ON f.id = a."farmerId"
    WHERE ${s.savings_f_sp} AND ${s.district_f} AND ${inPeriod(s, sql`x."createdAt"`)}`;
  const IN = sql`x.type IN ('CREDIT_AUTO', 'CREDIT_MANUAL')`;
  const OUT = sql`x.type IN ('RELEASE', 'EARLY_WITHDRAWAL')`;
  const people = sql`count(DISTINCT a."farmerId")::int people`;
  // Groups belong to a co-op, not to a savings custodian.
  const groups = sql`FROM "GroupContribution" g JOIN "Farmer" f ON f.id = g."farmerId"
    WHERE ${s.farmer_f} AND ${s.district_f} AND ${inPeriod(s, sql`g."createdAt"`)}`;
  return {
    stats: async () => {
      const [a, m, g] = await Promise.all([
        one<Record<string, number>>(
          sql`SELECT count(*)::int n, coalesce(sum(a."balanceLe"), 0)::float8 v, ${people} ${accounts}`,
        ),
        one<
          Record<string, number>
        >(sql`SELECT coalesce(sum(x."amountLe") FILTER (WHERE ${IN}), 0)::float8 saved,
          coalesce(sum(x."amountLe") FILTER (WHERE ${OUT}), 0)::float8 released,
          count(DISTINCT a."farmerId") FILTER (WHERE ${IN})::int savers,
          count(DISTINCT a."farmerId") FILTER (WHERE ${OUT})::int takers ${moves}`),
        one<Record<string, number>>(
          sql`SELECT coalesce(sum(g."amountLe"), 0)::float8 v, count(DISTINCT g."farmerId")::int people ${groups}`,
        ),
      ]);
      return [
        stat(s, "savingsBalance", "le", a.v!, a.people),
        stat(s, "savers", "n", m.savers!, m.savers),
        stat(s, "saved", "le", m.saved!, m.savers),
        stat(s, "released", "le", m.released!, m.takers),
        stat(s, "savingsAccounts", "n", a.n!, a.people),
        ...(g.people ? [stat(s, "groupSavings", "le", g.v!, g.people)] : []),
      ];
    },
    charts: [
      async () =>
        overTime(
          s,
          "savedAndReleased",
          await query(sql`SELECT ${day(s, sql`x."createdAt"`)} k, ${people}, coalesce(sum(x."amountLe") FILTER (WHERE ${IN}), 0)::float8 a,
            coalesce(sum(x."amountLe") FILTER (WHERE ${OUT}), 0)::float8 b ${moves} GROUP BY 1`),
          "lines",
          {
            unit: "le",
            cols: ["a", "b"],
            series: [{ t: "analytics.x.saved" }, { t: "analytics.x.released" }],
          },
        ),
      async () =>
        bars(
          s,
          "balanceByDistrict",
          await query(sql`SELECT d.name k, sum(a."balanceLe")::float8 v, ${people} FROM "SavingsAccount" a
            JOIN "SavingsProduct" sp ON sp.id = a."productId" JOIN "Farmer" f ON f.id = a."farmerId"
            JOIN "District" d ON d.id = f."districtId" WHERE ${s.savings_f_sp} AND ${s.district_f}
            GROUP BY 1 ORDER BY 2 DESC LIMIT 16`),
          { unit: "le" },
        ),
      async () =>
        bars(
          s,
          "savingsPct",
          await query(sql`SELECT trim_scale(a."autoSavePct")::text || '%' k, count(*)::int v, ${people} ${accounts}
            AND a."autoSavePct" IS NOT NULL GROUP BY a."autoSavePct" ORDER BY a."autoSavePct" LIMIT 10`),
          { unit: "n" },
        ),
      async () =>
        bars(
          s,
          "saversByGender",
          await query(
            sql`SELECT f.gender::text k, ${people}, count(DISTINCT a."farmerId")::int v ${accounts} GROUP BY 1 ORDER BY 3 DESC`,
          ),
          { unit: "n", label: keyed("gender") },
        ),
    ],
  };
};

const BANDS = ["BUILDING", "FAIR", "GOOD", "STRONG"];

const passport: Module = (s) => {
  const from = sql`FROM "CreditScore" cs JOIN "Farmer" f ON f.id = cs."farmerId"
    WHERE cs."isCurrent" AND ${s.score_f} AND ${s.district_f}`;
  const consents = sql`FROM "ConsentRequest" cr JOIN "Farmer" f ON f.id = cr."farmerId"
    WHERE ${s.consent_cr} AND ${s.district_f} AND ${inPeriod(s, sql`cr."createdAt"`)}`;
  const OK = sql`cs.band <> 'BUILDING'`;
  return {
    stats: async () => {
      const [r, c] = await Promise.all([
        one<
          Record<string, number>
        >(sql`SELECT count(*)::int n, count(*) FILTER (WHERE ${OK})::int ok, avg(cs.score)::float8 mean,
          count(*) FILTER (WHERE f.gender = 'FEMALE')::int w, count(*) FILTER (WHERE f.gender = 'FEMALE' AND ${OK})::int wok,
          count(*) FILTER (WHERE f.gender = 'MALE')::int m, count(*) FILTER (WHERE f.gender = 'MALE' AND ${OK})::int mok ${from}`),
        one<Record<string, number>>(
          sql`SELECT count(*) FILTER (WHERE cr.status = 'GRANTED')::int granted, count(DISTINCT cr."farmerId")::int people ${consents}`,
        ),
      ]);
      const w = pct(r.wok!, r.w!);
      const m = pct(r.mok!, r.m!);
      return [
        stat(s, "scored", "n", r.n!, r.n),
        stat(s, "meanScore", "n", r.mean ?? null, r.n),
        shareStat(s, "fairOrBetter", r.ok!, r.n!),
        // Fairness monitor: women's share minus men's, in points.
        stat(s, "genderGap", "pts", w == null || m == null ? null : w - m, Math.min(r.w!, r.m!)),
        stat(s, "consents", "n", c.granted!, c.people),
      ];
    },
    charts: [
      async () =>
        bars(
          s,
          "bands",
          ordered(
            await query(
              sql`SELECT cs.band::text k, count(*)::int v, count(*)::int people ${from} GROUP BY 1`,
            ),
            BANDS,
          ),
          { unit: "n", label: keyed("band") },
        ),
      async () => {
        const r = await one<Record<string, number>>(
          sql`SELECT ${Prisma.join(
            (
              [
                ["women", sql`f.gender = 'FEMALE'`],
                ["men", sql`f.gender = 'MALE'`],
                ["youth", YOUTH],
                ["older", sql`f."dateOfBirth" <= now() - interval '36 years'`],
              ] as const
            ).flatMap(([k, on]) => [
              sql`count(*) FILTER (WHERE ${on})::int AS ${Prisma.raw(k)}`,
              sql`count(*) FILTER (WHERE ${on} AND ${OK})::int AS ${Prisma.raw(`${k}_ok`)}`,
            ]),
          )} ${from}`,
        );
        return {
          key: "fairness",
          kind: "bars",
          unit: "pct",
          series: [],
          rows: ["women", "men", "youth", "older"].map((k) => {
            const x = shareStat(s, k, r[`${k}_ok`]!, r[k]!);
            return { label: { t: `analytics.group.${k}` }, values: [x.value], few: x.few };
          }),
        };
      },
      async () =>
        bars(
          s,
          "scoreByDistrict",
          await query(sql`SELECT d.name k, avg(cs.score)::float8 v, count(*)::int people FROM "CreditScore" cs
            JOIN "Farmer" f ON f.id = cs."farmerId" JOIN "District" d ON d.id = f."districtId"
            WHERE cs."isCurrent" AND ${s.score_f} AND ${s.district_f} GROUP BY 1 ORDER BY 2 DESC LIMIT 16`),
          { unit: "n" },
        ),
      async () =>
        bars(
          s,
          "consentsByStatus",
          await query(
            sql`SELECT cr.status::text k, count(*)::int v, count(DISTINCT cr."farmerId")::int people ${consents} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("consentStatus") },
        ),
    ],
  };
};

const BOOKED = sql`l.status IN ('DISBURSED', 'REPAYING', 'REPAID', 'LATE', 'DEFAULTED', 'RESTRUCTURED', 'WRITTEN_OFF')`;
/** Same definitions as the lender's portfolio (server/credit/portfolio.ts). */
const LENT = sql`coalesce(v."valueLe" - v."remainingLe", l."approvedLe", 0)`;
const OWED = sql`(CASE WHEN l.status = 'WRITTEN_OFF' THEN 0 ELSE greatest(coalesce(l."totalDueLe", 0) - l."repaidLe", 0) END)`;

const credit: Module = (s) => {
  const from = sql`FROM "Loan" l JOIN "Farmer" f ON f.id = l."farmerId" LEFT JOIN "InputVoucher" v ON v."loanId" = l.id`;
  const mine = sql`${s.loan_l} AND ${s.district_f}`;
  const fresh = sql`${BOOKED} AND ${mine} AND ${inPeriod(s, sql`l."disbursedAt"`)}`;
  const people = sql`count(DISTINCT l."farmerId")::int people`;
  return {
    stats: async () => {
      const [p, all] = await Promise.all([
        one<Record<string, number>>(
          sql`SELECT count(*)::int n, coalesce(sum(${LENT}), 0)::float8 v, ${people} ${from} WHERE ${fresh}`,
        ),
        one<Record<string, number>>(sql`SELECT coalesce(sum(${OWED}), 0)::float8 owed,
          coalesce(sum(${OWED}) FILTER (WHERE l."dueDate" <= now() - interval '31 days'), 0)::float8 par30,
          coalesce(sum(${OWED}) FILTER (WHERE l."dueDate" <= now() - interval '91 days'), 0)::float8 par90,
          coalesce(sum(l."totalDueLe") FILTER (WHERE l."dueDate" <= now()), 0)::float8 due,
          coalesce(sum(least(l."repaidLe", l."totalDueLe")) FILTER (WHERE l."dueDate" <= now()), 0)::float8 back, ${people}
          ${from} WHERE ${BOOKED} AND ${mine}`),
      ]);
      return [
        stat(s, "lent", "le", p.v!, p.people),
        stat(s, "loans", "n", p.n!, p.people),
        stat(s, "outstanding", "le", all.owed!, all.people),
        stat(s, "repaymentRate", "pct", pct(all.back!, all.due!), all.people),
        stat(s, "par30", "pct", pct(all.par30!, all.owed!), all.people),
        stat(s, "par90", "pct", pct(all.par90!, all.owed!), all.people),
      ];
    },
    charts: [
      async () => {
        const [out, back] = await Promise.all([
          query(
            sql`SELECT ${day(s, sql`l."disbursedAt"`)} k, sum(${LENT})::float8 v, ${people} ${from} WHERE ${fresh} GROUP BY 1`,
          ),
          query(sql`SELECT ${day(s, sql`x."createdAt"`)} k, sum(x."amountLe")::float8 v, ${people} FROM "LoanRepayment" x
            JOIN "Loan" l ON l.id = x."loanId" JOIN "Farmer" f ON f.id = l."farmerId"
            WHERE ${mine} AND ${inPeriod(s, sql`x."createdAt"`)} GROUP BY 1`),
        ]);
        return overTime(s, "lentAndRepaid", merge(out, back), "lines", {
          unit: "le",
          cols: ["a", "b"],
          series: [{ t: "analytics.x.lent" }, { t: "analytics.x.repaid" }],
        });
      },
      async () =>
        bars(
          s,
          "loansByStatus",
          await query(sql`SELECT l.status::text k, count(*)::int v, ${people} ${from} WHERE ${mine}
            AND ${inPeriod(s, sql`l."createdAt"`)} GROUP BY 1 ORDER BY 2 DESC`),
          { unit: "n", label: keyed("loanStatus") },
        ),
      async () =>
        bars(
          s,
          "lentByDistrict",
          await query(sql`SELECT d.name k, sum(${LENT})::float8 v, ${people} ${from} JOIN "District" d ON d.id = f."districtId"
            WHERE ${fresh} GROUP BY 1 ORDER BY 2 DESC LIMIT 16`),
          { unit: "le" },
        ),
      async () =>
        bars(
          s,
          "loansByGender",
          await query(
            sql`SELECT f.gender::text k, count(*)::int v, ${people} ${from} WHERE ${fresh} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("gender") },
        ),
    ],
  };
};

/** Two one-value lists as columns a and b. The smaller group decides whether the period is shown. */
function merge(a: Raw[], b: Raw[]): Raw[] {
  return [...new Set([...a, ...b].map((r) => r.k))].map((k) => {
    const x = a.find((r) => r.k === k);
    const y = b.find((r) => r.k === k);
    const people = [x?.people, y?.people].filter((n): n is number => !!n);
    return { k, a: x?.v ?? 0, b: y?.v ?? 0, people: people.length ? Math.min(...people) : 0 };
  });
}

const vouchers: Module = (s) => {
  const from = sql`FROM "VoucherRedemption" r JOIN "InputVoucher" v ON v.id = r."voucherId" JOIN "Farmer" f ON f.id = v."farmerId"`;
  const where = sql`WHERE ${s.redemption_r_v} AND ${s.district_f} AND ${inPeriod(s, sql`r."createdAt"`)}`;
  const people = sql`count(DISTINCT v."farmerId")::int people`;
  const items = sql`CROSS JOIN LATERAL jsonb_array_elements(r.items) i`;
  return {
    stats: async () => {
      const r = await one<
        Record<string, number>
      >(sql`SELECT count(*)::int n, coalesce(sum(r."amountLe"), 0)::float8 v, ${people},
        count(DISTINCT r."dealerId")::int dealers,
        coalesce(sum(r."amountLe") FILTER (WHERE r."settledAt" IS NULL), 0)::float8 waiting ${from} ${where}`);
      return [
        stat(s, "redeemed", "le", r.v!, r.people),
        stat(s, "redemptions", "n", r.n!, r.people),
        stat(s, "voucherFarmers", "n", r.people!, r.people),
        stat(s, "notSettled", "le", r.waiting!, r.people),
        ...(s.platform ? [stat(s, "activeDealers", "n", r.dealers!)] : []),
      ];
    },
    charts: [
      async () =>
        overTime(
          s,
          "redeemed",
          await query(
            sql`SELECT ${day(s, sql`r."createdAt"`)} k, sum(r."amountLe")::float8 v, ${people} ${from} ${where} GROUP BY 1`,
          ),
          "time",
          { unit: "le" },
        ),
      async () =>
        bars(
          s,
          "redeemedByCategory",
          await query(
            sql`SELECT i->>'category' k, sum((i->>'totalLe')::numeric)::float8 v, ${people} ${from} ${items} ${where} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "le", label: keyed("inputCategory") },
        ),
      async () =>
        bars(
          s,
          "redeemedItems",
          await query(
            sql`SELECT i->>'name' k, sum((i->>'totalLe')::numeric)::float8 v, ${people} ${from} ${items} ${where} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
          ),
          { unit: "le" },
        ),
      async () =>
        bars(
          s,
          "redeemedByDistrict",
          await query(sql`SELECT d.name k, sum(r."amountLe")::float8 v, ${people} ${from} JOIN "District" d ON d.id = f."districtId"
            ${where} GROUP BY 1 ORDER BY 2 DESC LIMIT 16`),
          { unit: "le" },
        ),
    ],
  };
};

const insurance: Module = (s) => {
  const from = sql`FROM "Policy" pol JOIN "InsuranceProduct" ip ON ip.id = pol."productId" JOIN "Farmer" f ON f.id = pol."farmerId"`;
  const mine = sql`${s.policy_pol_ip} AND ${s.district_f}`;
  const people = sql`count(DISTINCT pol."farmerId")::int people`;
  const premiums = sql`${from} JOIN "PremiumPayment" x ON x."policyId" = pol.id WHERE ${mine} AND ${inPeriod(s, sql`x."createdAt"`)}`;
  const claims = sql`${from} JOIN "Claim" x ON x."policyId" = pol.id AND x.status = 'PAID' WHERE ${mine} AND ${inPeriod(s, sql`x."paidAt"`)}`;
  return {
    stats: async () => {
      const [now, inn, out] = await Promise.all([
        one<Record<string, number>>(
          sql`SELECT count(*)::int n, coalesce(sum(pol."sumInsuredLe"), 0)::float8 v, ${people} ${from} WHERE ${mine} AND pol.status = 'ACTIVE'`,
        ),
        one<Record<string, number>>(
          sql`SELECT coalesce(sum(x."amountLe"), 0)::float8 v, ${people} ${premiums}`,
        ),
        one<Record<string, number>>(
          sql`SELECT coalesce(sum(x."amountLe"), 0)::float8 v, ${people} ${claims}`,
        ),
      ]);
      const small = Math.min(...[inn.people!, out.people!].filter(Boolean), Infinity);
      return [
        stat(s, "insured", "n", now.n!, now.people),
        stat(s, "sumInsured", "le", now.v!, now.people),
        stat(s, "premiums", "le", inn.v!, inn.people),
        stat(s, "paidOut", "le", out.v!, out.people),
        stat(s, "claimsRatio", "pct", pct(out.v!, inn.v!), small),
      ];
    },
    charts: [
      async () => {
        const [a, b] = await Promise.all([
          query(
            sql`SELECT ${day(s, sql`x."createdAt"`)} k, sum(x."amountLe")::float8 v, ${people} ${premiums} GROUP BY 1`,
          ),
          query(
            sql`SELECT ${day(s, sql`x."paidAt"`)} k, sum(x."amountLe")::float8 v, ${people} ${claims} GROUP BY 1`,
          ),
        ]);
        return overTime(s, "premiumsAndPayouts", merge(a, b), "lines", {
          unit: "le",
          cols: ["a", "b"],
          series: [{ t: "analytics.x.premiums" }, { t: "analytics.x.paidOut" }],
        });
      },
      async () =>
        bars(
          s,
          "policiesByStatus",
          await query(
            sql`SELECT pol.status::text k, count(*)::int v, ${people} ${from} WHERE ${mine} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("insurance.status") },
        ),
      async () =>
        bars(
          s,
          "policiesByDistrict",
          await query(sql`SELECT d.name k, count(*)::int v, ${people} ${from} JOIN "District" d ON d.id = pol."districtId"
            WHERE ${mine} GROUP BY 1 ORDER BY 2 DESC LIMIT 16`),
          { unit: "n" },
        ),
      async () =>
        bars(
          s,
          "policiesByProduct",
          await query(
            sql`SELECT ip.name k, count(*)::int v, ${people} ${from} WHERE ${mine} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
          ),
          { unit: "n" },
        ),
    ],
  };
};

const funding: Module = (s) => {
  const b: Scope = { ...s, mask: s.maskBackers };
  const from = sql`FROM "Campaign" c JOIN "LoanProduct" lp ON lp.id = c."loanProductId"`;
  const mine = sql`${s.campaign_c_lp} AND ${s.district_c}`;
  const PAID = sql`g.status IN ('CONFIRMED', 'REPAID')`;
  const pledges = sql`${from} JOIN "Pledge" g ON g."campaignId" = c.id AND ${PAID} WHERE ${mine} AND ${inPeriod(s, sql`g."confirmedAt"`)}`;
  const backers = sql`count(DISTINCT g."backerContact")::int people`;
  const loans = sql`${from} JOIN "Loan" l ON l."campaignId" = c.id AND l.status NOT IN ('CANCELLED', 'DECLINED')`;
  return {
    stats: async () => {
      const [c, g, l] = await Promise.all([
        one<Record<string, number>>(
          sql`SELECT count(*) FILTER (WHERE c.status = 'LIVE')::int live, count(*)::int n ${from} WHERE ${mine}`,
        ),
        one<Record<string, number>>(
          sql`SELECT coalesce(sum(g."amountLe"), 0)::float8 v, ${backers} ${pledges}`,
        ),
        one<
          Record<string, number>
        >(sql`SELECT coalesce(sum(l."approvedLe"), 0)::float8 lent, coalesce(sum(l."repaidLe"), 0)::float8 back,
          count(DISTINCT l."farmerId")::int people ${loans} WHERE ${mine}`),
      ]);
      return [
        stat(b, "pledged", "le", g.v!, g.people),
        stat(b, "backers", "n", g.people!, g.people),
        stat(s, "liveCampaigns", "n", c.live!),
        stat(s, "campaigns", "n", c.n!),
        stat(s, "lentFromCampaigns", "le", l.lent!, l.people),
        stat(s, "repaidToCampaigns", "le", l.back!, l.people),
      ];
    },
    charts: [
      async () =>
        overTime(
          b,
          "pledged",
          await query(
            sql`SELECT ${day(s, sql`g."confirmedAt"`)} k, sum(g."amountLe")::float8 v, ${backers} ${pledges} GROUP BY 1`,
          ),
          "time",
          { unit: "le" },
        ),
      async () =>
        bars(
          s,
          "campaignProgress",
          await query(sql`SELECT c.title k, (c."raisedLe" / c."targetLe" * 100)::float8 v, 0 people ${from} WHERE ${mine}
            AND c.status NOT IN ('DRAFT', 'SUBMITTED') ORDER BY c."opensAt" DESC LIMIT 10`),
          { unit: "pct" },
        ),
      async () =>
        overTime(
          s,
          "campaignRepayments",
          await query(sql`SELECT ${day(s, sql`x."createdAt"`)} k, sum(x."amountLe")::float8 v, count(DISTINCT l."farmerId")::int people
            ${loans} JOIN "LoanRepayment" x ON x."loanId" = l.id WHERE ${mine} AND ${inPeriod(s, sql`x."createdAt"`)} GROUP BY 1`),
          "time",
          { unit: "le" },
        ),
      async () =>
        bars(
          s,
          "campaignsByStatus",
          await query(
            sql`SELECT c.status::text k, count(*)::int v, 0 people ${from} WHERE ${mine} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("campaigns.status") },
        ),
    ],
  };
};

const market: Module = (s) => {
  const from = sql`FROM "MarketOrder" o JOIN "MarketSeller" s ON s.id = o."sellerId"`;
  const where = sql`WHERE ${s.seller_s} AND ${s.district_s} AND ${inPeriod(s, sql`o."createdAt"`)}`;
  const DONE = sql`o.status = 'COMPLETED'`;
  const people = sql`count(DISTINCT o."customerPhone")::int people`;
  const lines = sql`JOIN "MarketOrderItem" i ON i."orderId" = o.id JOIN "MarketProduct" mp ON mp.id = i."productId"`;
  return {
    stats: async () => {
      const r = await one<
        Record<string, number>
      >(sql`SELECT count(*)::int n, ${people}, count(*) FILTER (WHERE ${DONE})::int done,
        count(*) FILTER (WHERE o.status IN ('COMPLETED', 'CANCELLED', 'EXPIRED', 'REFUNDED'))::int closed,
        coalesce(sum(o."totalLe") FILTER (WHERE ${DONE}), 0)::float8 v,
        (avg(o."totalLe") FILTER (WHERE ${DONE}))::float8 mean ${from} ${where}`);
      return [
        stat(s, "marketSales", "le", r.v!, r.people),
        stat(s, "orders", "n", r.n!, r.people),
        stat(s, "customers", "n", r.people!, r.people),
        stat(s, "meanOrder", "le", r.mean ?? null, r.people),
        stat(s, "completedShare", "pct", pct(r.done!, r.closed!), r.people),
      ];
    },
    charts: [
      async () =>
        overTime(
          s,
          "marketSales",
          await query(
            sql`SELECT ${day(s, sql`o."createdAt"`)} k, sum(o."totalLe")::float8 v, ${people} ${from} ${where} AND ${DONE} GROUP BY 1`,
          ),
          "time",
          { unit: "le" },
        ),
      async () =>
        bars(
          s,
          "salesByCategory",
          await query(sql`SELECT mc."nameKey" k, sum(i."totalLe")::float8 v, ${people} ${from} ${lines}
            JOIN "MarketCategory" mc ON mc.id = mp."categoryId" ${where} AND ${DONE} GROUP BY 1 ORDER BY 2 DESC`),
          { unit: "le", label: keyed("market.cat") },
        ),
      async () =>
        s.platform
          ? bars(
              s,
              "salesByShop",
              await query(
                sql`SELECT s."displayName" k, sum(o."totalLe")::float8 v, ${people} ${from} ${where} AND ${DONE} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
              ),
              { unit: "le" },
            )
          : bars(
              s,
              "salesByProduct",
              await query(
                sql`SELECT mp.title k, sum(i."totalLe")::float8 v, ${people} ${from} ${lines} ${where} AND ${DONE} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
              ),
              { unit: "le" },
            ),
      async () =>
        bars(
          s,
          "ordersByStatus",
          await query(
            sql`SELECT o.status::text k, count(*)::int v, ${people} ${from} ${where} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("market.status") },
        ),
    ],
  };
};

/** What the last screen of a USSD session was about. */
const TOPIC = sql`CASE WHEN u."lastState" ~* 'balance' THEN 'balance' WHEN u."lastState" ~* 'loan|voucher' THEN 'loans'
  WHEN u."lastState" ~* 'saving|goal|lock' THEN 'savings' WHEN u."lastState" ~* 'sale|pay|statement' THEN 'sales'
  WHEN u."lastState" ~* 'record' THEN 'records' WHEN u."lastState" ~* 'insur' THEN 'insurance'
  WHEN u."lastState" ~* 'price' THEN 'prices' ELSE 'other' END`;

const channel: Module = (s) => {
  // Phone numbers belong to a district only through the farmer.
  const near = (phone: Prisma.Sql) =>
    s.districtId
      ? sql`EXISTS (SELECT 1 FROM "Farmer" f WHERE f.phone = ${phone} AND ${s.district_f})`
      : sql`TRUE`;
  const ussd = sql`FROM "UssdSessionLog" u WHERE ${inPeriod(s, sql`u."createdAt"`)} AND ${near(sql`u.phone`)}`;
  const sms = sql`FROM "Notification" n WHERE n.channel = 'SMS' AND ${inPeriod(s, sql`n."createdAt"`)} AND ${near(sql`n.phone`)}`;
  const uPeople = sql`count(DISTINCT u.phone)::int people`;
  const nPeople = sql`count(DISTINCT n.phone)::int people`;
  return {
    stats: async () => {
      const [u, n, i] = await Promise.all([
        one<Record<string, number>>(
          sql`SELECT count(*)::int n, count(*) FILTER (WHERE u.outcome = 'COMPLETED')::int ok, ${uPeople} ${ussd}`,
        ),
        one<
          Record<string, number>
        >(sql`SELECT count(*)::int n, count(*) FILTER (WHERE n.status IN ('SENT', 'DELIVERED'))::int ok,
          count(*) FILTER (WHERE n.status IN ('SENT', 'DELIVERED', 'FAILED'))::int tried, ${nPeople} ${sms}`),
        one<
          Record<string, number>
        >(sql`SELECT count(*)::int n, count(DISTINCT i."from")::int people FROM "InboundSms" i
          WHERE ${inPeriod(s, sql`i."receivedAt"`)} AND ${near(sql`i."from"`)}`),
      ]);
      return [
        stat(s, "ussdSessions", "n", u.n!, u.people),
        stat(s, "ussdUsers", "n", u.people!, u.people),
        stat(s, "ussdCompleted", "pct", pct(u.ok!, u.n!), u.people),
        stat(s, "smsSent", "n", n.ok!, n.people),
        stat(s, "smsDelivered", "pct", pct(n.ok!, n.tried!), n.people),
        stat(s, "smsReplies", "n", i.n!, i.people),
      ];
    },
    charts: [
      async () =>
        overTime(
          s,
          "ussdSessions",
          await query(sql`SELECT ${day(s, sql`u."createdAt"`)} k, ${uPeople}, count(*) FILTER (WHERE u.outcome = 'COMPLETED')::int a,
            count(*) FILTER (WHERE u.outcome IS DISTINCT FROM 'COMPLETED')::int b ${ussd} GROUP BY 1`),
          "stack",
          {
            unit: "n",
            cols: ["a", "b"],
            series: [{ t: "analytics.x.completed" }, { t: "analytics.x.notCompleted" }],
          },
        ),
      async () =>
        bars(
          s,
          "ussdTopics",
          await query(
            sql`SELECT ${TOPIC} k, count(*)::int v, ${uPeople} ${ussd} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("analytics.topic") },
        ),
      async () =>
        overTime(
          s,
          "smsSent",
          await query(
            sql`SELECT ${day(s, sql`n."createdAt"`)} k, count(*)::int v, ${nPeople} ${sms} GROUP BY 1`,
          ),
          "time",
          { unit: "n" },
        ),
      async () =>
        bars(
          s,
          "smsByLanguage",
          await query(
            sql`SELECT n.locale k, count(*)::int v, ${nPeople} ${sms} GROUP BY 1 ORDER BY 2 DESC`,
          ),
          { unit: "n", label: keyed("analytics.lang") },
        ),
    ],
  };
};

export const KPIS: Record<ModuleKey, Module> = {
  farmers,
  trade,
  payments,
  savings,
  passport,
  credit,
  vouchers,
  insurance,
  funding,
  market,
  channel,
};
