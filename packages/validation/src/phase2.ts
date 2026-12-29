import { z } from "zod";
import { MobileMoneyProvider, PledgeProblemReason } from "@agrilink/db/enums";
import { pinEntry } from "./finance";
import { moneyLe } from "./money";
import { normalizeSlPhone } from "./phone";
import { positiveMoney } from "./trade";

/** Module 12 — insurance and crowdfunding. */

const name = (min: number, max: number) => z.string().trim().min(min).max(max);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
const id = z.string().min(1).max(64);
const day = z.coerce.date();

/** Set by SaloneFarm (SUPER_ADMIN) after checking the licence. */
export const partnerProfileSchema = z.object({
  licenceNo: optional(60),
  licenceChecked: z.boolean().default(false),
  fundingProvider: z.enum(MobileMoneyProvider).optional().nullable(),
  fundingAccount: optional(40),
  checkoutUrl: optional(300).refine((v) => !v || /^https:\/\/[^\s]+$/.test(v), {
    message: "Use a full https:// address",
  }),
});
export type PartnerProfileInput = z.input<typeof partnerProfileSchema>;

const decimal = z.coerce
  .number()
  .min(0)
  .max(100_000)
  .transform((n) => String(n));
const tiers = z
  .array(
    z.object({ threshold: decimal, payoutPct: z.coerce.number().gt(0).max(100).transform(String) }),
  )
  .min(1, "Add at least one payout step")
  .max(5);

export const triggerSpecSchema = z.object({
  metric: z.enum(["RAINFALL_MM", "YIELD_KG_PER_ACRE"]),
  direction: z.enum(["BELOW", "ABOVE"]),
  tiers,
  byDistrict: z.record(id, tiers).optional(),
});

export const insuranceProductSchema = z
  .object({
    insurerOrgId: id,
    name: name(3, 60),
    description: optional(500),
    type: z.enum(["WEATHER_INDEX", "AREA_YIELD"]),
    cropIds: z.array(id).max(30).default([]),
    districtIds: z.array(id).max(30).default([]),
    premiumPct: z.coerce
      .number()
      .gt(0)
      .max(50)
      .transform((n) => n.toFixed(2)),
    sumInsuredRule: z.enum(["FIXED", "LOAN_AMOUNT"]),
    fixedSumLe: positiveMoney.optional().nullable(),
    triggerSpec: triggerSpecSchema,
    enrolBy: day,
    coverFrom: day,
    coverTo: day,
    bundleWithLoanProductIds: z.array(id).max(50).default([]),
  })
  .superRefine((p, ctx) => {
    const bad = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (p.enrolBy > p.coverFrom) bad("enrolBy", "The last day to join can't be after cover starts");
    if (p.coverFrom >= p.coverTo) bad("coverTo", "Cover must end after it starts");
    if (p.sumInsuredRule === "FIXED" && !p.fixedSumLe) bad("fixedSumLe", "Enter the sum insured");
    if (p.sumInsuredRule === "LOAN_AMOUNT" && !p.bundleWithLoanProductIds.length)
      bad("bundleWithLoanProductIds", "Cover for the loan amount needs at least one loan product");
    if ((p.type === "WEATHER_INDEX") !== (p.triggerSpec.metric === "RAINFALL_MM"))
      bad("triggerSpec", "Rain cover uses rainfall; harvest cover uses yield");
  });
export type InsuranceProductInput = z.input<typeof insuranceProductSchema>;

export const enrolPolicySchema = z.object({ productId: id, pin: pinEntry });
export const cancelPolicySchema = z.object({ pin: pinEntry });

export const readingSchema = z.object({
  productId: id,
  district: z.string().trim().min(2).max(60),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM, e.g. 2027-06"),
  value: z.coerce.number().min(0).max(100_000),
});
export type ReadingInput = z.input<typeof readingSchema>;
export const readingFeedSchema = z.object({
  eventId: z.string().min(1).max(100),
  readings: z.array(readingSchema).min(1).max(200),
});

export const campaignSchema = z
  .object({
    title: name(8, 90),
    story: name(80, 4000),
    targetLe: positiveMoney,
    expectedReturnPct: z
      .union([z.literal(""), z.null(), z.coerce.number().min(0).max(50)])
      .optional()
      .transform((v) => (v === "" || v == null ? null : v.toFixed(2))),
    riskDisclosure: name(80, 1500),
    partnerOrgId: id,
    loanProductId: id,
    opensAt: day,
    closesAt: day,
  })
  .refine((c) => c.closesAt > c.opensAt, {
    path: ["closesAt"],
    message: "The closing day must be after the opening day",
  });
export type CampaignInput = z.input<typeof campaignSchema>;

export const reviewCampaignSchema = z
  .object({
    decision: z.enum(["APPROVE", "RETURN"]),
    note: z.string().trim().max(500).optional(),
  })
  .refine((r) => r.decision === "APPROVE" || (r.note?.length ?? 0) >= 5, {
    path: ["note"],
    message: "Say what must change",
  });

export const pledgeSchema = z.object({
  name: name(2, 80),
  contact: name(5, 120),
  amountLe: positiveMoney,
  acceptRisk: z.literal(true, { error: "Accept the risk statement to continue" }),
});
export type PledgeInput = z.input<typeof pledgeSchema>;

/** Same person, however they typed it: "076 123456" is "+23276123456", "A@x.sl" is "a@x.sl". */
export const contactKey = (contact: string) =>
  (contact.includes("@") ? null : normalizeSlPhone(contact)) ??
  contact.toLowerCase().replace(/\s+/g, "");

/** A backer looks up their own pledge. The code works with or without "PLG-", spaces and capitals. */
export const checkPledgeSchema = z.object({
  code: z
    .string()
    .trim()
    .max(40)
    .transform((v) =>
      v
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .replace(/^PLG/, ""),
    )
    .refine((v) => /^[0-9A-Z]{4,20}$/.test(v), {
      message: "Enter the code as you got it, like PLG-1A2B3C4D5E.",
    })
    .transform((v) => `PLG-${v}`),
  contact: z.string().trim().min(5, "Enter the phone or email you gave.").max(120),
});
export type CheckPledgeInput = z.input<typeof checkPledgeSchema>;

/** The partner's staff write down what the partner already paid back. */
export const pledgePaybackSchema = z.object({ amountLe: positiveMoney, reference: name(3, 80) });
export type PledgePaybackInput = z.input<typeof pledgePaybackSchema>;
/** `seen` stands for the shares that were on the screen. */
export const campaignPaybackSchema = pledgePaybackSchema.extend({ seen: z.string().max(100) });
export type CampaignPaybackInput = z.input<typeof campaignPaybackSchema>;

/** A wrong payback: what it should have been. 0 = it never happened. */
export const correctionSchema = z.object({ amountLe: moneyLe, reason: name(5, 300) });
export type CorrectionInput = z.input<typeof correctionSchema>;
export const correctionDecisionSchema = z
  .object({ approve: z.boolean(), note: optional(300) })
  .refine((v) => v.approve || v.note, { path: ["note"], message: "Say why you decline." });
export type CorrectionDecisionInput = z.input<typeof correctionDecisionSchema>;

/** The backer proves the pledge is theirs the same way as when they look at it. */
export const pledgeProblemSchema = checkPledgeSchema.extend({
  reason: z.enum(PledgeProblemReason),
  message: name(10, 1000),
});
export type PledgeProblemInput = z.input<typeof pledgeProblemSchema>;
export const problemAnswerSchema = z.object({ answer: name(5, 1000), reference: optional(80) });
export type ProblemAnswerInput = z.input<typeof problemAnswerSchema>;
export const problemSolvedSchema = z.object({ resolution: name(5, 1000) });
export type ProblemSolvedInput = z.input<typeof problemSolvedSchema>;

export const pledgeEventSchema = z.object({
  eventId: z.string().min(1).max(100),
  type: z.enum(["pledge.confirmed", "pledge.cancelled", "pledge.refunded", "pledge.repaid"]),
  pledgeRef: z.string().min(1).max(40),
  partnerRef: z.string().min(1).max(100),
  amountLe: positiveMoney,
});
export type PledgeEvent = z.output<typeof pledgeEventSchema>;
