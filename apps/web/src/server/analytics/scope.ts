import "server-only";
import { Prisma, type Role } from "@agrilink/db";
import { type Actor, can } from "@agrilink/validation/permissions";
import { forbidden } from "../errors";
import type { Period } from "./period";

export const MODULES = [
  "farmers",
  "trade",
  "payments",
  "savings",
  "passport",
  "credit",
  "vouchers",
  "insurance",
  "funding",
  "market",
  "channel",
] as const;
export type ModuleKey = (typeof MODULES)[number];

const COOP: ModuleKey[] = [
  "farmers",
  "trade",
  "payments",
  "savings",
  "passport",
  "credit",
  "insurance",
  "funding",
  "market",
];
/** What each role may see. Everything is limited to its own organisation in `scopeFor`. */
const ACCESS: Partial<Record<Role, readonly ModuleKey[]>> = {
  SUPER_ADMIN: MODULES,
  PROGRAMME_OFFICER: MODULES,
  COOP_ADMIN: COOP,
  BUYER_ADMIN: ["trade", "payments"],
  LENDER_ADMIN: ["credit", "vouchers", "passport", "savings", "funding"],
  AGRO_DEALER: ["vouchers", "market"],
  INSURER: ["insurance"],
  FUNDING_PARTNER: ["funding"],
  AGENT: ["farmers"],
};
export const modulesFor = (actor: Actor): readonly ModuleKey[] =>
  can(actor, "analytics.read") ? (ACCESS[actor.role] ?? []) : [];

export interface Scope {
  period: Period;
  /** All of SaloneFarm: may be split by organisation */
  platform: boolean;
  /** Hide groups under five people */
  mask: boolean;
  /** The same for backers of a campaign: the partner that holds their money knows them */
  maskBackers: boolean;
  /** SQL conditions; the alias each one expects is in its name. */
  farmer_f: Prisma.Sql;
  purchase_p: Prisma.Sql;
  payment_pay: Prisma.Sql;
  savings_f_sp: Prisma.Sql;
  score_f: Prisma.Sql;
  consent_cr: Prisma.Sql;
  loan_l: Prisma.Sql;
  redemption_r_v: Prisma.Sql;
  policy_pol_ip: Prisma.Sql;
  campaign_c_lp: Prisma.Sql;
  seller_s: Prisma.Sql;
  /** Farmer's district (alias f); true without a district filter */
  district_f: Prisma.Sql;
  district_s: Prisma.Sql;
  district_c: Prisma.Sql;
  districtId?: string;
}

/** Members of a co-op have no say in who sees single savings, scores or loans: totals only. */
const MASKED_FOR_COOP: ModuleKey[] = ["savings", "passport", "credit", "insurance", "funding"];

export function scopeFor(
  actor: Actor,
  module: ModuleKey,
  period: Period,
  districtId?: string,
): Scope {
  if (!modulesFor(actor).includes(module)) throw forbidden();
  const all = Prisma.sql`TRUE`;
  const none = Prisma.sql`FALSE`;
  const platform = actor.role === "SUPER_ADMIN" || actor.role === "PROGRAMME_OFFICER";
  const org = actor.orgId ?? "-";
  const base = platform ? all : none;
  const s: Scope = {
    period,
    platform,
    mask:
      actor.role === "PROGRAMME_OFFICER" ||
      actor.role === "FUNDING_PARTNER" ||
      (actor.role === "COOP_ADMIN" && MASKED_FOR_COOP.includes(module)) ||
      (actor.role === "LENDER_ADMIN" && module === "funding"),
    maskBackers: actor.role !== "SUPER_ADMIN" && actor.role !== "FUNDING_PARTNER",
    farmer_f: base,
    purchase_p: base,
    payment_pay: base,
    savings_f_sp: base,
    score_f: base,
    consent_cr: base,
    loan_l: base,
    redemption_r_v: base,
    policy_pol_ip: base,
    campaign_c_lp: base,
    seller_s: base,
    district_f: all,
    district_s: all,
    district_c: all,
  };
  // Only the platform view can be filtered by district.
  if (platform && districtId) {
    s.districtId = districtId;
    s.district_f = Prisma.sql`f."districtId" = ${districtId}`;
    s.district_s = Prisma.sql`s."districtId" = ${districtId}`;
    s.district_c = Prisma.sql`c."cooperativeId" IN (SELECT id FROM "Organization" WHERE "districtId" = ${districtId})`;
  }
  switch (actor.role) {
    case "COOP_ADMIN":
      s.farmer_f = s.savings_f_sp = s.score_f = Prisma.sql`f."cooperativeId" = ${org}`;
      s.loan_l = s.policy_pol_ip = s.consent_cr = s.farmer_f;
      s.purchase_p = Prisma.sql`p."buyerOrgId" = ${org}`;
      s.payment_pay = Prisma.sql`pay."payerOrgId" = ${org}`;
      s.campaign_c_lp = Prisma.sql`c."cooperativeId" = ${org}`;
      s.seller_s = Prisma.sql`s."orgId" = ${org}`;
      break;
    case "BUYER_ADMIN":
      s.purchase_p = Prisma.sql`p."buyerOrgId" = ${org}`;
      s.payment_pay = Prisma.sql`pay."payerOrgId" = ${org}`;
      break;
    case "LENDER_ADMIN":
      s.loan_l = Prisma.sql`l."lenderOrgId" = ${org}`;
      s.redemption_r_v = Prisma.sql`v."funderOrgId" = ${org}`;
      s.savings_f_sp = Prisma.sql`sp."custodianOrgId" = ${org}`;
      // Scores only of farmers whose permission is valid today.
      s.score_f = Prisma.sql`EXISTS (SELECT 1 FROM "ConsentRequest" x WHERE x."farmerId" = f.id
        AND x."requesterOrgId" = ${org} AND x.status = 'GRANTED' AND x."expiresAt" > now())`;
      s.consent_cr = Prisma.sql`cr."requesterOrgId" = ${org}`;
      s.campaign_c_lp = Prisma.sql`lp."lenderOrgId" = ${org} AND c.status <> 'DRAFT'`;
      break;
    case "AGRO_DEALER":
      s.redemption_r_v = Prisma.sql`r."dealerId" IN (SELECT id FROM "AgroDealer" WHERE "orgId" = ${org})`;
      s.seller_s = Prisma.sql`s."orgId" = ${org}`;
      break;
    case "INSURER":
      s.policy_pol_ip = Prisma.sql`ip."insurerOrgId" = ${org}`;
      break;
    case "FUNDING_PARTNER":
      s.campaign_c_lp = Prisma.sql`c."partnerOrgId" = ${org} AND c.status <> 'DRAFT'`;
      break;
    case "PROGRAMME_OFFICER":
      s.campaign_c_lp = Prisma.sql`c.status NOT IN ('DRAFT', 'SUBMITTED')`;
      break;
    case "AGENT":
      s.farmer_f = Prisma.sql`f."registeredById" = ${actor.userId}`;
      break;
  }
  return s;
}
