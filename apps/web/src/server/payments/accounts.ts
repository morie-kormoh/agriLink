import "server-only";
import { type Db, type OrgPaymentAccount, prisma } from "@agrilink/db";
import {
  TenkiPayAdapter,
  checkKeys,
  decryptSecret,
  encryptSecret,
  environmentOfKey,
  maskKey,
} from "@agrilink/payments";
import { type Actor, can } from "@agrilink/validation/permissions";
import { z } from "zod";
import { audit } from "../audit";
import { isDemoMode } from "../demo/flags";
import { env, isProd } from "../env";
import { AppError, forbidden, notFound } from "../errors";

/**
 * Organisations' own TenkiPay business accounts (module 04 §5, §7). SaloneFarm signs requests with an
 * organisation's keys; the money stays in that organisation's account. Secrets are encrypted at rest
 * and never leave the server.
 */

export function encryptionKey(): string {
  const k = env().PAYMENTS_ENCRYPTION_KEY ?? (isProd() ? undefined : env().AUTH_SECRET);
  if (!k) throw new AppError("CONFLICT", "PAYMENTS_ENCRYPTION_KEY is not set on the server.");
  return k;
}

const keyCtx = () => ({ production: isProd(), demo: isDemoMode() });

export const connectAccountSchema = z.object({
  publicKey: z.string().trim().min(10).max(200),
  secretKey: z.string().trim().min(10).max(200),
  webhookSecret: z.string().trim().max(200).optional().or(z.literal("")),
  walletNumber: z.string().trim().max(40).optional().or(z.literal("")),
  label: z.string().trim().max(80).optional().or(z.literal("")),
});

/** Safe view of an account for screens and the API. */
export function publicView(a: OrgPaymentAccount) {
  return {
    id: a.id,
    orgId: a.orgId,
    provider: a.provider,
    environment: a.environment,
    publicKey: maskKey(a.publicKey),
    walletNumber: a.walletNumber,
    label: a.label,
    active: a.active,
    hasWebhookSecret: !!a.webhookSecretEnc,
    verifiedAt: a.verifiedAt,
    lastError: a.lastError,
    webhookPath: `/api/webhooks/tenkipay/${a.id}`,
  };
}

function orgFor(actor: Actor, orgId?: string) {
  const id = orgId ?? actor.orgId;
  if (!id) throw new AppError("FORBIDDEN", "Choose a workspace first.");
  if (!can(actor, "paymentAccount.manage")) throw forbidden();
  if (actor.role !== "SUPER_ADMIN" && id !== actor.orgId) throw forbidden();
  return id;
}

export async function listPaymentAccounts(actor: Actor, orgId?: string) {
  const id = orgFor(actor, orgId);
  const rows = await prisma.orgPaymentAccount.findMany({
    where: { orgId: id },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(publicView);
}

/** Connect (or replace) the organisation's TenkiPay keys for the environment the keys belong to. */
export async function connectPaymentAccount(
  actor: Actor,
  input: z.input<typeof connectAccountSchema>,
  orgId?: string,
) {
  const id = orgFor(actor, orgId);
  const data = connectAccountSchema.parse(input);
  const check = checkKeys(data.publicKey, data.secretKey, keyCtx());
  if (!check.ok) throw new AppError("VALIDATION", check.error);
  const key = encryptionKey();
  const org = await prisma.organization.findUnique({ where: { id }, select: { name: true } });
  if (!org) throw notFound("Organisation");
  const values = {
    publicKey: data.publicKey,
    secretKeyEnc: encryptSecret(data.secretKey, key),
    webhookSecretEnc: data.webhookSecret ? encryptSecret(data.webhookSecret, key) : null,
    walletNumber: data.walletNumber || null,
    label: data.label || `${org.name} — TenkiPay`,
    active: true,
    verifiedAt: null,
    lastError: null,
  };
  const account = await prisma.$transaction(async (tx) => {
    const a = await tx.orgPaymentAccount.upsert({
      where: {
        orgId_provider_environment: {
          orgId: id,
          provider: "TENKIPAY",
          environment: check.environment,
        },
      },
      create: { orgId: id, environment: check.environment, createdById: actor.userId, ...values },
      update: values,
    });
    await audit(tx, {
      actor,
      action: "paymentAccount.connected",
      entity: "OrgPaymentAccount",
      entityId: a.id,
      after: {
        environment: a.environment,
        publicKey: maskKey(a.publicKey),
        wallet: a.walletNumber,
      },
    });
    return a;
  });
  // Try it straight away so the person sees whether the keys work.
  return testPaymentAccount(actor, account.id).catch(() => publicView(account));
}

/** Signed call to GET /balance: proves the keys, clock and signing all work. */
export async function testPaymentAccount(actor: Actor, accountId: string) {
  const a = await prisma.orgPaymentAccount.findUnique({ where: { id: accountId } });
  if (!a) throw notFound("Payment account");
  orgFor(actor, a.orgId);
  try {
    const balance = await tenkipayAdapter(a).balance();
    const updated = await prisma.orgPaymentAccount.update({
      where: { id: a.id },
      data: { verifiedAt: new Date(), lastError: null },
    });
    return { ...publicView(updated), balanceLe: balance };
  } catch (e) {
    const updated = await prisma.orgPaymentAccount.update({
      where: { id: a.id },
      data: { lastError: (e as Error).message.slice(0, 300) },
    });
    return { ...publicView(updated), balanceLe: null };
  }
}

export async function setPaymentAccountActive(actor: Actor, accountId: string, active: boolean) {
  const a = await prisma.orgPaymentAccount.findUnique({ where: { id: accountId } });
  if (!a) throw notFound("Payment account");
  orgFor(actor, a.orgId);
  return prisma.$transaction(async (tx) => {
    const u = await tx.orgPaymentAccount.update({ where: { id: a.id }, data: { active } });
    await audit(tx, {
      actor,
      action: active ? "paymentAccount.enabled" : "paymentAccount.disabled",
      entity: "OrgPaymentAccount",
      entityId: a.id,
    });
    return publicView(u);
  });
}

/** Which environment this server pays in: SANDBOX unless it's production with demo mode off. */
export function currentEnvironment(): "SANDBOX" | "LIVE" {
  return isProd() && !isDemoMode() ? "LIVE" : "SANDBOX";
}

/** The organisation's active TenkiPay account for the current environment, if connected. */
export async function activeAccountFor(db: Db, orgId: string | null | undefined) {
  if (!orgId) return null;
  return db.orgPaymentAccount.findFirst({
    where: { orgId, provider: "TENKIPAY", environment: currentEnvironment(), active: true },
  });
}

/** Adapter acting for one organisation. Re-checks the key rules on every use. */
export function tenkipayAdapter(a: OrgPaymentAccount) {
  const key = encryptionKey();
  const secretKey = decryptSecret(a.secretKeyEnc, key);
  const check = checkKeys(a.publicKey, secretKey, keyCtx());
  if (!check.ok) throw new AppError("CONFLICT", check.error);
  if (environmentOfKey(a.publicKey) !== a.environment)
    throw new AppError("CONFLICT", "Payment account keys don't match its environment.");
  return new TenkiPayAdapter({
    publicKey: a.publicKey,
    secretKey,
    baseUrl: env().TENKIPAY_BASE_URL,
    webhookSecret: a.webhookSecretEnc ? decryptSecret(a.webhookSecretEnc, key) : null,
  });
}

/** Platform sandbox account from env, used for the demo when an organisation hasn't connected one. */
export async function ensurePlatformSandboxAccount(orgId: string, createdById: string) {
  const pk = process.env.TENKIPAY_PLATFORM_PUBLIC_KEY;
  const sk = process.env.TENKIPAY_PLATFORM_SECRET_KEY;
  if (!pk || !sk || environmentOfKey(pk) !== "SANDBOX") return null;
  const key = encryptionKey();
  return prisma.orgPaymentAccount.upsert({
    where: { orgId_provider_environment: { orgId, provider: "TENKIPAY", environment: "SANDBOX" } },
    create: {
      orgId,
      environment: "SANDBOX",
      publicKey: pk,
      secretKeyEnc: encryptSecret(sk, key),
      webhookSecretEnc: process.env.TENKIPAY_PLATFORM_WEBHOOK_SECRET
        ? encryptSecret(process.env.TENKIPAY_PLATFORM_WEBHOOK_SECRET, key)
        : null,
      walletNumber: process.env.TENKIPAY_PLATFORM_WALLET ?? null,
      label: "SaloneFarm demo sandbox",
      createdById,
    },
    update: {},
  });
}
