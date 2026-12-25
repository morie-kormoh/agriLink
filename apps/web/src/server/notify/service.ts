import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import {
  type TemplateKey,
  type TemplateVar,
  checkTemplateBody,
  getTemplate,
  renderBody,
  smsSize,
  toGsm,
} from "@agrilink/i18n";
import { normalizeSlPhone } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { logDemoSms } from "../demo/sms-log";
import { env } from "../env";
import { AppError, forbidden, notFound } from "../errors";
import { queue } from "../queues";
import { type SmsKind, smsProvider } from "./providers";
import { afterQuietHours, dayRange, nextMorning } from "./schedule";

/**
 * Notifications (module 10). Every SMS becomes a Notification row first, then goes to the gateway,
 * so it can be found, retried, resent and matched with its delivery report. People with an account
 * also get the message under the bell. Sending never throws: a payment must not fail because an
 * SMS did.
 */
export const MAX_ATTEMPTS = 3;
const LEASE_MS = 2 * 60_000;
const backoffMs = (attempt: number) => 30_000 * 4 ** (attempt - 1); // 30 s, 2 min

interface Message {
  phone: string;
  userId: string | null;
  templateKey: string;
  locale: string;
  body: string;
  category: "TRANSACTIONAL" | "REMINDER";
  sensitive: boolean;
  href: string | null;
  dedupeKey: string | null;
  now: Date;
}

export interface NotifyInput {
  template: TemplateKey;
  vars: Record<string, TemplateVar>;
  /** Who: an account, or a phone number (farmers without an account). */
  userId?: string;
  phone?: string;
  /** Default: the language saved on the account, or the co-op's language for a farmer without one. */
  locale?: string;
  /** Same key = same message: a second call does nothing. */
  dedupeKey?: string;
  href?: string;
  now?: Date;
}

const isDuplicate = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

async function recipient(input: { userId?: string; phone?: string }) {
  const where = input.userId ? { id: input.userId } : { phone: input.phone! };
  const user = await prisma.user.findUnique({
    where,
    select: { id: true, phone: true, locale: true },
  });
  return { user, phone: input.phone ?? user?.phone ?? null };
}

/** Farmers registered by an agent may share a phone or have no account: use their co-op's language. */
async function coopLocale(phone: string): Promise<string | null> {
  const f = await prisma.farmer.findFirst({
    where: { phone, cooperativeId: { not: null } },
    select: { cooperativeId: true },
  });
  if (!f?.cooperativeId) return null;
  const c = await prisma.cooperative.findUnique({
    where: { orgId: f.cooperativeId },
    select: { defaultLocale: true },
  });
  return c?.defaultLocale ?? null;
}

/** Send a template. Returns the notification id, or null when it was a duplicate or failed to queue. */
export async function notify(input: NotifyInput): Promise<string | null> {
  try {
    const tpl = getTemplate(input.template);
    const { user, phone } = await recipient(input);
    if (!phone) return null;
    const wanted = input.locale ?? user?.locale ?? (await coopLocale(phone));
    const locale = wanted === "kri" ? "kri" : "en";
    const custom = await prisma.notificationTemplate.findUnique({
      where: { key_locale: { key: input.template, locale } },
    });
    let body: string;
    try {
      body = renderBody(custom?.body ?? tpl.body[locale], locale, input.vars);
    } catch (e) {
      if (!custom) throw e;
      console.error(`[notify] edited template ${input.template}/${locale} failed, using built-in`);
      body = renderBody(tpl.body[locale], locale, input.vars);
    }
    return await enqueue({
      phone,
      userId: user?.id ?? null,
      templateKey: input.template,
      locale,
      body,
      category: tpl.category,
      sensitive: tpl.sensitive ?? false,
      href: input.href ?? tpl.href ?? null,
      dedupeKey: input.dedupeKey ?? null,
      now: input.now ?? new Date(),
    });
  } catch (e) {
    console.error(`[notify] ${input.template} failed:`, (e as Error).message);
    return null;
  }
}

/** Under the bell only, without an SMS. Never throws, like `notify`. */
export async function notifyBell(
  userIds: string[],
  template: TemplateKey,
  vars: Record<string, TemplateVar>,
  href?: string,
) {
  try {
    const tpl = getTemplate(template);
    const [users, edits] = await Promise.all([
      prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, locale: true },
      }),
      prisma.notificationTemplate.findMany({ where: { key: template } }),
    ]);
    await prisma.notification.createMany({
      data: users.map((u) => {
        const locale = u.locale === "kri" ? "kri" : "en";
        const body = edits.find((e) => e.locale === locale)?.body ?? tpl.body[locale];
        return {
          userId: u.id,
          channel: "IN_APP" as const,
          category: tpl.category,
          templateKey: template,
          locale,
          renderedBody: renderBody(body, locale, vars),
          href: href ?? tpl.href ?? null,
          status: "DELIVERED" as const,
          sentAt: new Date(),
        };
      }),
    });
  } catch (e) {
    console.error(`[notify] ${template} failed:`, (e as Error).message);
  }
}

/** When a reminder may go out: outside quiet hours, on a day without another reminder. */
async function reminderSlot(phone: string, now: Date): Promise<Date | null> {
  let at = afterQuietHours(now);
  for (let tries = 0; tries < 3; tries++) {
    const taken = await prisma.notification.count({
      where: {
        phone,
        channel: "SMS",
        category: "REMINDER",
        status: { in: ["QUEUED", "SENT", "DELIVERED"] },
        sendAfter: dayRange(at),
      },
    });
    if (!taken) return at;
    at = nextMorning(at);
  }
  return null;
}

async function enqueue(m: Message): Promise<string | null> {
  const sms = toGsm(m.body);
  const slot = m.category === "REMINDER" ? await reminderSlot(m.phone, m.now) : m.now;
  let row;
  try {
    row = await prisma.notification.create({
      data: {
        userId: m.userId,
        phone: m.phone,
        channel: "SMS",
        category: m.category,
        templateKey: m.templateKey,
        locale: m.locale,
        renderedBody: sms,
        sensitive: m.sensitive,
        status: slot ? "QUEUED" : "SUPPRESSED",
        error: slot ? null : "Too many reminders this week",
        segments: smsSize(sms).segments,
        dedupeKey: m.dedupeKey,
        sendAfter: slot ?? m.now,
      },
    });
  } catch (e) {
    if (isDuplicate(e)) return null;
    throw e;
  }
  // The bell keeps the proper Krio letters; codes never appear there.
  if (m.userId && !m.sensitive) {
    await prisma.notification.create({
      data: {
        userId: m.userId,
        channel: "IN_APP",
        category: m.category,
        templateKey: m.templateKey,
        locale: m.locale,
        renderedBody: m.body,
        href: m.href,
        status: "DELIVERED",
        sentAt: m.now,
      },
    });
  }
  if (slot && slot <= m.now) {
    if (env().SMS_PROVIDER === "queue" || env().SMS_EXECUTION === "queue") {
      try {
        await queue("sms").add("deliver", { notificationId: row.id });
        return row.id;
      } catch (e) {
        console.error("[notify] queue unavailable, sending now:", (e as Error).message);
      }
    }
    await deliverNotification(row.id, m.now);
  }
  return row.id;
}

/** One-time codes and private links don't stay in the database. */
function maskSecrets(body: string): string {
  return body.replace(/https?:\/\/\S+/g, "[link]").replace(/(?<![-\w])\d{4,8}\b/g, "******");
}

const KINDS: Partial<Record<TemplateKey, SmsKind>> = {
  "auth.otp": "otp",
  "voucher.code": "otp",
  "market.pickupCode": "code",
  "account.invite": "invite",
  "account.pinChanged": "security",
  "account.pinLocked": "security",
  "farmer.welcome": "welcome",
};
const kindOf = (templateKey: string): SmsKind => KINDS[templateKey as TemplateKey] ?? "general";

/** One delivery attempt. Safe to call twice at the same time: only one caller gets the message. */
export async function deliverNotification(id: string, now = new Date()): Promise<boolean> {
  const n = await prisma.notification.findUnique({ where: { id } });
  if (!n || n.channel !== "SMS" || n.status !== "QUEUED" || !n.phone || n.sendAfter > now)
    return false;
  // Take it: if this process stops half-way, it becomes due again after the lease.
  const claimed = await prisma.notification.updateMany({
    where: { id, status: "QUEUED", attempts: n.attempts, sendAfter: n.sendAfter },
    data: { attempts: { increment: 1 }, sendAfter: new Date(now.getTime() + LEASE_MS) },
  });
  if (claimed.count !== 1) return false;
  const attempt = n.attempts + 1;
  const provider = smsProvider();
  const kind = kindOf(n.templateKey);
  let providerRef: string | null;
  try {
    ({ providerRef } = await provider.send(n.phone, n.renderedBody, {
      senderId: env().SMS_SENDER_ID,
      kind,
    }));
  } catch (e) {
    const last = attempt >= MAX_ATTEMPTS;
    await prisma.notification.update({
      where: { id },
      data: {
        status: last ? "FAILED" : "QUEUED",
        provider: provider.name,
        error: (e as Error).message.slice(0, 300),
        sendAfter: last ? n.sendAfter : new Date(now.getTime() + backoffMs(attempt)),
        ...(last && n.sensitive ? { renderedBody: maskSecrets(n.renderedBody) } : {}),
      },
    });
    return false;
  }
  await prisma.notification.update({
    where: { id },
    data: {
      status: "SENT",
      provider: provider.name,
      providerRef,
      error: null,
      sentAt: now,
      sendAfter: n.sendAfter, // the day it was planned for (one reminder a day)
      ...(n.sensitive ? { renderedBody: maskSecrets(n.renderedBody) } : {}),
    },
  });
  await logDemoSms({ to: n.phone, body: n.renderedBody, kind, at: now.toISOString() });
  return true;
}

/** Retries, and reminders that waited for the morning (worker: every minute). */
export async function deliverDue(now = new Date(), limit = 200) {
  const due = await prisma.notification.findMany({
    where: { channel: "SMS", status: "QUEUED", sendAfter: { lte: now } },
    orderBy: { sendAfter: "asc" },
    take: limit,
    select: { id: true },
  });
  let sent = 0;
  for (let i = 0; i < due.length; i += 10) {
    const done = await Promise.all(due.slice(i, i + 10).map((d) => deliverNotification(d.id, now)));
    sent += done.filter(Boolean).length;
  }
  return { due: due.length, sent };
}

/** Delivery report from the gateway. A late "sent" never replaces "delivered". */
export async function applyDeliveryReport(body: Record<string, unknown>) {
  const provider = smsProvider();
  const report = provider.parseDeliveryReport(body);
  if (!report) return { updated: 0 };
  if (report.status === "SENT") return { updated: 0 };
  const r = await prisma.notification.updateMany({
    where: { provider: provider.name, providerRef: report.providerRef, status: "SENT" },
    data: { status: report.status, error: report.error ?? null },
  });
  return { updated: r.count };
}

// ---- The bell ------------------------------------------------------------------------------------

export async function unreadCount(userId: string) {
  return prisma.notification.count({ where: { userId, channel: "IN_APP", readAt: null } });
}

export async function listMyNotifications(
  userId: string,
  opts: { page?: number; take?: number } = {},
) {
  const take = Math.min(opts.take ?? 30, 100);
  const page = Math.max(1, opts.page ?? 1);
  const where = { userId, channel: "IN_APP" as const };
  const [items, total, unread] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * take,
      take,
      select: { id: true, renderedBody: true, href: true, readAt: true, createdAt: true },
    }),
    prisma.notification.count({ where }),
    unreadCount(userId),
  ]);
  return {
    items: items.map(({ renderedBody, ...n }) => ({ ...n, body: renderedBody })),
    total,
    unread,
    page,
    pages: Math.max(1, Math.ceil(total / take)),
  };
}

/** Mark one message (or all, without an id) as read. */
export async function markRead(userId: string, id?: string) {
  const r = await prisma.notification.updateMany({
    where: { userId, channel: "IN_APP", readAt: null, ...(id ? { id } : {}) },
    data: { readAt: new Date() },
  });
  return { updated: r.count };
}

// ---- Admin ---------------------------------------------------------------------------------------

const STATUSES = ["QUEUED", "SENT", "DELIVERED", "FAILED", "SUPPRESSED"] as const;
export type NotificationStatusFilter = (typeof STATUSES)[number];
export const NOTIFICATION_STATUSES = STATUSES;

export async function searchNotifications(
  actor: Actor,
  filters: { phone?: string; status?: string; page?: number } = {},
) {
  if (!can(actor, "admin.all")) throw forbidden();
  const take = 50;
  const page = Math.max(1, filters.page ?? 1);
  const digits = filters.phone?.replace(/\D/g, "").replace(/^0/, "");
  const phone = filters.phone
    ? (normalizeSlPhone(filters.phone) ?? (digits ? { contains: digits } : undefined))
    : undefined;
  const where: Prisma.NotificationWhereInput = {
    channel: "SMS",
    ...(phone ? { phone } : {}),
    ...(STATUSES.includes(filters.status as NotificationStatusFilter)
      ? { status: filters.status as NotificationStatusFilter }
      : {}),
  };
  const since = new Date(Date.now() - 7 * 86_400_000);
  const [rows, total, counts] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * take,
      take,
    }),
    prisma.notification.count({ where }),
    prisma.notification.groupBy({
      by: ["status"],
      where: { channel: "SMS", createdAt: { gte: since } },
      _count: { _all: true },
      _sum: { segments: true },
    }),
  ]);
  return {
    rows,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / take)),
    week: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Partial<
      Record<NotificationStatusFilter, number>
    >,
    weekSegments: counts
      .filter((c) => c.status === "SENT" || c.status === "DELIVERED")
      .reduce((s, c) => s + (c._sum.segments ?? 0), 0),
  };
}

/** Support: send the same text again. Codes can't be resent; the person asks for a new one. */
export async function resendNotification(actor: Actor, id: string) {
  if (!can(actor, "admin.all")) throw forbidden();
  const n = await prisma.notification.findUnique({ where: { id } });
  if (!n || n.channel !== "SMS" || !n.phone) throw notFound("Message");
  if (n.sensitive)
    throw new AppError(
      "CONFLICT",
      "Codes can't be sent again. Ask the person to request a new one.",
    );
  if (n.status === "QUEUED")
    throw new AppError("CONFLICT", "This message is still waiting to be sent.");
  const copy = await prisma.$transaction(async (tx) => {
    const c = await tx.notification.create({
      data: {
        userId: n.userId,
        phone: n.phone,
        channel: "SMS",
        category: "TRANSACTIONAL",
        templateKey: n.templateKey,
        locale: n.locale,
        renderedBody: n.renderedBody,
        segments: n.segments,
      },
    });
    await audit(tx, {
      actor,
      action: "notification.resent",
      entity: "Notification",
      entityId: n.id,
      after: { newId: c.id, template: n.templateKey },
    });
    return c;
  });
  await deliverNotification(copy.id, new Date(Math.max(Date.now(), copy.sendAfter.getTime())));
  return prisma.notification.findUniqueOrThrow({ where: { id: copy.id } });
}

export async function listTemplateEdits(actor: Actor) {
  if (!can(actor, "admin.all")) throw forbidden();
  return prisma.notificationTemplate.findMany();
}

/** Save an admin's wording, or go back to the built-in text (body = null). */
export async function saveTemplate(
  actor: Actor,
  input: { key: TemplateKey; locale: "en" | "kri"; body: string | null },
) {
  if (!can(actor, "admin.all")) throw forbidden();
  const { key, locale } = input;
  const tpl = getTemplate(key);
  if (!tpl) throw notFound("Template");
  const body = input.body?.trim() ?? null;
  if (body !== null) {
    const problem = checkTemplateBody(key, locale, body);
    if (problem)
      throw new AppError(
        "VALIDATION",
        problem.code === "SYNTAX"
          ? "The text has a mistake in its { } parts."
          : problem.code === "TOO_LONG"
            ? "The text is longer than 2 SMS."
            : problem.code === "UNKNOWN_VALUE"
              ? `{${problem.name}} is not a value of this message.`
              : `The text must contain {${problem.name}}.`,
      );
  }
  await prisma.$transaction(async (tx) => {
    const where = { key_locale: { key, locale } };
    const before = await tx.notificationTemplate.findUnique({ where });
    if (body === null || body === tpl.body[locale])
      await tx.notificationTemplate.deleteMany({ where: { key, locale } });
    else
      await tx.notificationTemplate.upsert({
        where,
        create: { key, locale, body, updatedById: actor.userId },
        update: { body, updatedById: actor.userId },
      });
    await audit(tx, {
      actor,
      action: "template.updated",
      entity: "NotificationTemplate",
      entityId: `${key}:${locale}`,
      before: { body: before?.body ?? tpl.body[locale] },
      after: { body: body ?? tpl.body[locale] },
    });
  });
}
