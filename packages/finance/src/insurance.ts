import Decimal from "decimal.js";
import { money } from "./credit";

/** Index insurance (module 12) — pure functions: premiums, triggers and payouts. */

export type TriggerMetric = "RAINFALL_MM" | "YIELD_KG_PER_ACRE";
export type TriggerDirection = "BELOW" | "ABOVE";
export interface TriggerTier {
  threshold: string;
  payoutPct: string;
}
export interface TriggerSpec {
  metric: TriggerMetric;
  /** BELOW: pays when the reading is under the threshold (drought); ABOVE: over it (flood). */
  direction: TriggerDirection;
  tiers: TriggerTier[];
  /** District id → its own steps, where the normal rain or yield is different. */
  byDistrict?: Record<string, TriggerTier[]>;
}

/** The most a single sale may give to a premium (% of what is left after a loan repayment). */
export const PREMIUM_MAX_PCT = 30;

const cents = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

export function sumInsured(
  rule: "FIXED" | "LOAN_AMOUNT",
  fixedSumLe: Decimal.Value | null | undefined,
  loanAmountLe?: Decimal.Value | null,
): string {
  const v = rule === "FIXED" ? fixedSumLe : loanAmountLe;
  if (v == null || new Decimal(v).lte(0)) throw new Error("No sum insured");
  return cents(new Decimal(v)).toFixed(2);
}

export function premiumFor(sumInsuredLe: Decimal.Value, premiumPct: Decimal.Value): string {
  return cents(new Decimal(sumInsuredLe).mul(premiumPct).div(100)).toFixed(2);
}

/** Which step a reading reaches. Exactly on the threshold pays nothing. The highest payout counts. */
export function evaluateTrigger(
  spec: TriggerSpec,
  districtId: string,
  value: Decimal.Value,
): { triggered: boolean; payoutPct: string | null } {
  const tiers = spec.byDistrict?.[districtId] ?? spec.tiers;
  const reading = new Decimal(value);
  let best: Decimal | null = null;
  for (const t of tiers) {
    const hit = spec.direction === "BELOW" ? reading.lt(t.threshold) : reading.gt(t.threshold);
    if (hit && (!best || best.lt(t.payoutPct))) best = new Decimal(t.payoutPct);
  }
  return best && best.gt(0)
    ? { triggered: true, payoutPct: Decimal.min(best, 100).toFixed(2) }
    : { triggered: false, payoutPct: null };
}

/** Payout for one policy. All payouts together never pass the sum insured. */
export function claimAmount(
  sumInsuredLe: Decimal.Value,
  payoutPct: Decimal.Value,
  alreadyClaimedLe: Decimal.Value,
): string {
  const full = cents(new Decimal(sumInsuredLe).mul(payoutPct).div(100));
  const left = new Decimal(sumInsuredLe).minus(alreadyClaimedLe);
  return Decimal.max(0, Decimal.min(full, left)).toFixed(2);
}

/** First and last moment of a "YYYY-MM" period (UTC). */
export function periodRange(period: string): { start: Date; end: Date } {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period);
  if (!m) throw new Error(`Invalid period ${period}`);
  const [y, mo] = [Number(m[1]), Number(m[2])];
  return { start: new Date(Date.UTC(y, mo - 1, 1)), end: new Date(Date.UTC(y, mo, 1)) };
}

/** Only whole months inside the cover count, so nobody can join once part of the month is known. */
export function periodInCover(period: string, coverFrom: Date, coverTo: Date): boolean {
  const { start, end } = periodRange(period);
  return start >= coverFrom && end.getTime() - 86_400_000 <= coverTo.getTime();
}

export interface CoverTerms {
  insurerName: string;
  productName: string;
  premiumLe: Decimal.Value;
  sumInsuredLe: Decimal.Value;
  enrolBy: Date;
  coverFrom: Date;
  coverTo: Date;
  spec: TriggerSpec;
  districtId: string;
  districtName: string;
  /** SALES: taken from sales or paid by link. LOAN: the lender pays it and it is added to the loan. */
  mode: "SALES" | "LOAN";
}

const UNIT: Record<TriggerMetric, string> = { RAINFALL_MM: "mm", YIELD_KG_PER_ACRE: "kg/acre" };

/** Plain-language terms the farmer accepts with PIN: the same lines in the app and on USSD. */
export function coverDisclosure(c: CoverTerms, locale: "en" | "kri" = "en") {
  const date = (d: Date) =>
    d.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  const kri = locale === "kri";
  const tiers = c.spec.byDistrict?.[c.districtId] ?? c.spec.tiers;
  const steps = tiers
    .map((t) => {
      const pay = money(premiumFor(c.sumInsuredLe, t.payoutPct));
      const at = `${new Decimal(t.threshold).toString()} ${UNIT[c.spec.metric]}`;
      const below = c.spec.direction === "BELOW";
      return kri
        ? `${below ? "dɔŋ" : "pas"} ${at} = ${pay}`
        : `${below ? "under" : "over"} ${at} = ${pay}`;
    })
    .join("; ");
  const rain = c.spec.metric === "RAINFALL_MM";
  const lines = kri
    ? [
        `${c.insurerName}: ${c.productName}`,
        `Primiɔm: ${money(c.premiumLe)}. Di mɔs we i kin pe: ${money(c.sumInsuredLe)}.`,
        c.mode === "LOAN"
          ? `Di lɛnda go pe di primiɔm we yu yuz yu vawcha fɔs tɛm, ɛn i go ad pan yu lɔn. No fi pan am.`
          : `Di primiɔm go kɔmɔt na yu sɛl (nɔ pas ${PREMIUM_MAX_PCT}% pan wan sɛl), ɔ pe am na di app. I fɔ dɔn pe bifo ${date(c.enrolBy)}, ɔ di kɔva nɔ go stat ɛn yu mɔni go kam bak.`,
        `Kɔva: ${date(c.coverFrom)} to ${date(c.coverTo)}, na ${c.districtName}.`,
        `I de pe fɔ ${rain ? "di ren we fɔdɔm insay wan mɔnt" : "di avɛst"} na yu distrikt: ${steps}.`,
        `Nɔbɔdi nɔ go kam luk yu fam. If yu fam pwɛl bɔt di distrikt nɔmba ɔrayt, i nɔ go pe.`,
        `Wi go gi di inshɔrans kɔmpni yu nem, SaloneFarm ID ɛn distrikt.`,
      ]
    : [
        `${c.insurerName}: ${c.productName}`,
        `Premium: ${money(c.premiumLe)}. The most it can pay you: ${money(c.sumInsuredLe)}.`,
        c.mode === "LOAN"
          ? `Your lender pays the premium when you first use your voucher and adds it to your loan. No fee is charged on it.`
          : `The premium comes from your sales (up to ${PREMIUM_MAX_PCT}% of a sale), or pay it in the app. It must be fully paid before ${date(c.enrolBy)}, or cover does not start and your money is sent back.`,
        `Cover: ${date(c.coverFrom)} to ${date(c.coverTo)}, in ${c.districtName}.`,
        `It pays by the ${rain ? "rain measured in a month" : "harvest measured"} for your whole district: ${steps}.`,
        `Nobody inspects your farm. If your farm does badly but the district number is fine, it does not pay.`,
        `We give the insurer your name, SaloneFarm ID and district.`,
      ];
  return {
    premiumLe: new Decimal(c.premiumLe).toFixed(2),
    sumInsuredLe: new Decimal(c.sumInsuredLe).toFixed(2),
    lines,
    text: lines.join("\n"),
  };
}
