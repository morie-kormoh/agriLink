import "server-only";
import { cache } from "react";
import { type FaqCategory, type Prisma, prisma } from "@agrilink/db";
import {
  type ContactDetails,
  FAQ_CATEGORIES,
  aboutSchema,
  contactDetailsSchema,
  faqSchema,
} from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import type { z } from "zod";
import { audit } from "../audit";
import { forbidden, notFound } from "../errors";
import { DEFAULT_ABOUT } from "./defaults";

/** Public texts that admins edit in Admin → Website: About, contact details and FAQs. */
const EMPTY_CONTACT: ContactDetails = {
  phone: "",
  whatsapp: "",
  email: "",
  addressEn: "",
  addressKri: "",
  hoursEn: "",
  hoursKri: "",
};

const read = async (key: string) =>
  (await prisma.siteContent.findUnique({ where: { key } }))?.value ?? null;

/** Texts saved before a field existed keep working: the missing field shows its built-in text. */
export async function getAbout() {
  const value = (await read("about")) as Partial<Record<"en" | "kri", object>> | null;
  const saved = aboutSchema.safeParse({
    en: { ...DEFAULT_ABOUT.en, ...value?.en },
    kri: { ...DEFAULT_ABOUT.kri, ...value?.kri },
  });
  return saved.success ? saved.data : DEFAULT_ABOUT;
}

/** Shown in the footer of every public page, so a problem here must not take those pages down. */
export const getContact = cache(async (): Promise<ContactDetails> => {
  try {
    const saved = contactDetailsSchema.safeParse(await read("contact"));
    return saved.success ? saved.data : EMPTY_CONTACT;
  } catch (e) {
    console.error("[site] contact details unavailable:", (e as Error).message);
    return EMPTY_CONTACT;
  }
});

function onlyAdmin(actor: Actor) {
  if (!can(actor, "admin.all")) throw forbidden();
}

async function save(actor: Actor, key: string, value: Prisma.InputJsonObject) {
  await prisma.$transaction(async (tx) => {
    const before = await tx.siteContent.findUnique({ where: { key } });
    await tx.siteContent.upsert({
      where: { key },
      create: { key, value, updatedById: actor.userId },
      update: { value, updatedById: actor.userId },
    });
    await audit(tx, {
      actor,
      action: "site.updated",
      entity: "SiteContent",
      entityId: key,
      before: before?.value,
      after: value,
    });
  });
}

export async function saveAbout(actor: Actor, input: unknown) {
  onlyAdmin(actor);
  await save(actor, "about", aboutSchema.parse(input));
}

export async function saveContact(actor: Actor, input: unknown) {
  onlyAdmin(actor);
  await save(actor, "contact", contactDetailsSchema.parse(input));
}

/** Published questions in the reader's language (English where Krio is missing), by category. */
export async function publicFaqs(locale: string) {
  const items = await prisma.faqItem.findMany({
    where: { published: true },
    orderBy: [{ sort: "asc" }, { createdAt: "asc" }],
  });
  const kri = locale === "kri";
  return FAQ_CATEGORIES.map((category) => ({
    category,
    items: items
      .filter((f) => f.category === category)
      .map((f) => {
        // Both parts in one language: a Krio question with an English answer reads badly.
        const translated = kri && f.questionKri && f.answerKri;
        return {
          id: f.id,
          question: translated ? f.questionKri! : f.questionEn,
          answer: translated ? f.answerKri! : f.answerEn,
        };
      }),
  })).filter((g) => g.items.length);
}

export async function allFaqs(actor: Actor) {
  onlyAdmin(actor);
  const items = await prisma.faqItem.findMany({ orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
  const order = (c: FaqCategory) => FAQ_CATEGORIES.indexOf(c);
  return items.sort((a, b) => order(a.category) - order(b.category));
}

export async function saveFaq(actor: Actor, input: z.input<typeof faqSchema>) {
  onlyAdmin(actor);
  const { id, questionKri, answerKri, ...rest } = faqSchema.parse(input);
  const data = { ...rest, questionKri: questionKri || null, answerKri: answerKri || null };
  return prisma.$transaction(async (tx) => {
    const before = id ? await tx.faqItem.findUnique({ where: { id } }) : null;
    if (id && !before) throw notFound("Question");
    const faq = before
      ? await tx.faqItem.update({ where: { id: before.id }, data })
      : await tx.faqItem.create({ data });
    await audit(tx, {
      actor,
      action: before ? "faq.updated" : "faq.created",
      entity: "FaqItem",
      entityId: faq.id,
      before,
      after: data,
    });
    return faq;
  });
}

export async function deleteFaq(actor: Actor, id: string) {
  onlyAdmin(actor);
  await prisma.$transaction(async (tx) => {
    const before = await tx.faqItem.findUnique({ where: { id } });
    if (!before) throw notFound("Question");
    await tx.faqItem.delete({ where: { id } });
    await audit(tx, { actor, action: "faq.deleted", entity: "FaqItem", entityId: id, before });
  });
}
