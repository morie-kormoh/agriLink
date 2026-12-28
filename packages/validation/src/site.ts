import { z } from "zod";
import { normalizeSlPhone } from "./phone";

/** Texts of the public pages, and messages to the SaloneFarm team. */
export const FAQ_CATEGORIES = [
  "GENERAL",
  "FARMERS",
  "PAYMENTS",
  "LOANS",
  "MARKET",
  "SAFETY",
] as const;

const text = (max: number) => z.string().trim().max(max, "This text is too long");
const required = (max: number) => text(max).min(1, "Fill in this field");
const phone = text(30).refine(
  (v) => !v || /^\+?[\d ()-]{7,20}$/.test(v),
  "Enter a valid phone number",
);

export const contactDetailsSchema = z.object({
  phone,
  whatsapp: phone,
  email: z.union([z.literal(""), z.email("Enter a valid email address")]),
  addressEn: text(300),
  addressKri: text(300),
  hoursEn: text(200),
  hoursKri: text(200),
});
export type ContactDetails = z.infer<typeof contactDetailsSchema>;

const aboutText = z.object({
  title: required(120),
  lead: required(400),
  body: required(8000),
  vision: required(500),
  mission: required(500),
});
export const aboutSchema = z.object({ en: aboutText, kri: aboutText });
export type AboutText = z.infer<typeof aboutText>;

export const faqSchema = z.object({
  id: z.string().optional(),
  category: z.enum(FAQ_CATEGORIES),
  questionEn: required(200),
  answerEn: required(3000),
  questionKri: text(200),
  answerKri: text(3000),
  sort: z.coerce.number().int().min(0).max(9999),
  published: z.boolean(),
});

export const SUPPORT_MESSAGE_MAX = 2000;
export const supportMessageSchema = z.object({ body: required(SUPPORT_MESSAGE_MAX) });

/** A visitor without an account: we need a way to answer. */
export const supportGuestSchema = z.object({
  name: required(80),
  contact: text(120)
    .transform((v) => normalizeSlPhone(v) ?? v)
    .refine(
      (v) => /^\+\d{8,15}$/.test(v) || z.email().safeParse(v).success,
      "Enter a phone number or an email address",
    ),
});
