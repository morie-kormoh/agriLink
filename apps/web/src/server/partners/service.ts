import "server-only";
import { randomBytes } from "node:crypto";
import { type OrgType, prisma } from "@agrilink/db";
import { decryptSecret, encryptSecret } from "@agrilink/payments";
import { partnerProfileSchema, type PartnerProfileInput } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { hmac, safeEqual } from "../crypto";
import { AppError, forbidden, notFound } from "../errors";
import { encryptionKey } from "../payments/accounts";

/**
 * Licensed partners of module 12: insurers and crowdfunding platforms. Only SaloneFarm can say that a
 * licence was checked, and nothing of a partner without a checked licence can be sold or funded.
 */
const PARTNER_TYPES: OrgType[] = ["INSURER", "CROWDFUND_PARTNER"];
const MAX_AGE_MS = 5 * 60_000;

/** Prisma filter: an active partner organisation whose licence SaloneFarm has checked. */
export const licensed = {
  active: true,
  partnerProfile: { is: { licenceNo: { not: null }, licenceVerifiedAt: { not: null } } },
};

export async function isLicensed(orgId: string) {
  return !!(await prisma.organization.findFirst({ where: { id: orgId, ...licensed } }));
}

export async function listPartners(actor: Actor) {
  if (!can(actor, "partner.manage")) throw forbidden();
  const orgs = await prisma.organization.findMany({
    where: { type: { in: PARTNER_TYPES } },
    orderBy: [{ type: "asc" }, { name: "asc" }],
    include: { partnerProfile: true },
  });
  return orgs.map(({ partnerProfile: p, ...o }) => ({
    id: o.id,
    name: o.name,
    type: o.type,
    active: o.active,
    licenceNo: p?.licenceNo ?? null,
    licenceVerifiedAt: p?.licenceVerifiedAt ?? null,
    fundingProvider: p?.fundingProvider ?? null,
    fundingAccount: p?.fundingAccount ?? null,
    checkoutUrl: p?.checkoutUrl ?? null,
    hasWebhookSecret: !!p?.webhookSecretEnc,
  }));
}

export async function savePartnerProfile(actor: Actor, orgId: string, input: PartnerProfileInput) {
  if (!can(actor, "partner.manage")) throw forbidden();
  const d = partnerProfileSchema.parse(input);
  if (d.licenceChecked && !d.licenceNo)
    throw new AppError("VALIDATION", "Enter the licence number you checked.");
  const org = await prisma.organization.findFirst({
    where: { id: orgId, type: { in: PARTNER_TYPES } },
    include: { partnerProfile: true },
  });
  if (!org) throw notFound("Partner");
  const before = org.partnerProfile;
  // A new number needs a new check.
  const same = before?.licenceNo === d.licenceNo ? before?.licenceVerifiedAt : null;
  const data = {
    licenceNo: d.licenceNo,
    licenceVerifiedAt: d.licenceChecked ? (same ?? new Date()) : null,
    fundingProvider: d.fundingProvider ?? null,
    fundingAccount: d.fundingAccount,
    checkoutUrl: d.checkoutUrl,
  };
  await prisma.$transaction(async (tx) => {
    await tx.partnerProfile.upsert({ where: { orgId }, create: { orgId, ...data }, update: data });
    await audit(tx, {
      actor,
      action: "partner.profile_saved",
      entity: "Organization",
      entityId: orgId,
      before: before && {
        licenceNo: before.licenceNo,
        licenceVerifiedAt: before.licenceVerifiedAt,
        fundingAccount: before.fundingAccount,
        checkoutUrl: before.checkoutUrl,
      },
      after: data,
    });
  });
}

/** New secret for messages from the partner. Shown once; the old one stops working. */
export async function newWebhookSecret(actor: Actor, orgId: string): Promise<string> {
  if (!can(actor, "partner.manage")) throw forbidden();
  const p = await prisma.partnerProfile.findUnique({ where: { orgId } });
  if (!p) throw new AppError("CONFLICT", "Save the partner's details first.");
  const secret = `whsec_${randomBytes(24).toString("base64url")}`;
  await prisma.$transaction(async (tx) => {
    await tx.partnerProfile.update({
      where: { orgId },
      data: { webhookSecretEnc: encryptSecret(secret, encryptionKey()) },
    });
    await audit(tx, {
      actor,
      action: "partner.webhook_secret_changed",
      entity: "Organization",
      entityId: orgId,
    });
  });
  return secret;
}

/** Signature = hex HMAC-SHA256 of "{timestamp}.{body}" with the partner's own secret. */
export function signPartnerBody(secret: string, timestamp: string, body: string) {
  return hmac(`${timestamp}.${body}`, secret);
}

/** Read a signed message from a partner, or throw. The answer never says which part was wrong. */
export async function verifiedPartnerBody(
  request: Request,
  orgId: string,
  type: OrgType,
): Promise<unknown> {
  const body = await request.text();
  const ts = request.headers.get("x-agrilink-timestamp") ?? "";
  const signature = request.headers.get("x-agrilink-signature") ?? "";
  const org = await prisma.organization.findFirst({
    where: { id: orgId, type, active: true },
    include: { partnerProfile: true },
  });
  const enc = org?.partnerProfile?.webhookSecretEnc;
  const fresh = /^\d{10}$/.test(ts) && Math.abs(Date.now() - Number(ts) * 1000) <= MAX_AGE_MS;
  if (
    !enc ||
    !fresh ||
    !safeEqual(signature, signPartnerBody(decryptSecret(enc, encryptionKey()), ts, body))
  )
    throw new AppError("UNAUTHENTICATED", "Invalid signature.");
  try {
    return JSON.parse(body);
  } catch {
    throw new AppError("VALIDATION", "The body is not valid JSON.");
  }
}

/**
 * Apply a partner's message once. Messages can be sent again: after success nothing happens,
 * after an error it is tried again.
 */
export async function oncePerEvent<T>(
  partnerOrgId: string,
  event: { eventId: string; type: string },
  body: unknown,
  apply: () => Promise<T>,
): Promise<{ duplicate: boolean; result?: T }> {
  const key = { partnerOrgId_eventId: { partnerOrgId, eventId: event.eventId } };
  const row = await prisma.partnerEvent.upsert({
    where: key,
    create: {
      partnerOrgId,
      eventId: event.eventId,
      type: event.type,
      body: body as object,
    },
    update: {},
  });
  if (row.processedAt) return { duplicate: true };
  try {
    const result = await apply();
    await prisma.partnerEvent.update({
      where: key,
      data: { processedAt: new Date(), error: null },
    });
    return { duplicate: false, result };
  } catch (e) {
    await prisma.partnerEvent.update({
      where: key,
      data: { error: (e as Error).message.slice(0, 300) },
    });
    throw e;
  }
}
