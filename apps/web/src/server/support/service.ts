import "server-only";
import { type Prisma, prisma } from "@agrilink/db";
import {
  formatSlPhone,
  normalizeSlPhone,
  supportGuestSchema,
  supportMessageSchema,
} from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { hmac, safeEqual } from "../crypto";
import { env } from "../env";
import { AppError, forbidden, notFound } from "../errors";
import { notify, notifyBell } from "../notify/service";
import { hitRateLimit } from "../rate-limit";

/**
 * Messages between people and the SaloneFarm team: one conversation per person. Someone without an
 * account is known by a signed token (cookie, or the link in the SMS that says we answered).
 */
export type Person = { userId: string } | { threadId: string };

export interface ChatMessage {
  id: string;
  fromAdmin: boolean;
  /** Only admins see which colleague answered. */
  author: string | null;
  body: string;
  at: string;
}
export interface Chat {
  status: "OPEN" | "CLOSED";
  messages: ChatMessage[];
}

const SHOWN = 200;
/** An open chat asks for news every 5 seconds, so someone seen this recently is reading along. */
const ACTIVE_MS = 20_000;

const signature = (threadId: string) => hmac(`support:${threadId}`).slice(0, 32);
export const guestToken = (threadId: string) => `${threadId}.${signature(threadId)}`;
export function readGuestToken(token: string | undefined): { threadId: string } | null {
  const [threadId, sig, ...rest] = token?.split(".") ?? [];
  if (!threadId || !sig || rest.length || !safeEqual(sig, signature(threadId))) return null;
  return { threadId };
}

const threadOf = (person: Person): Prisma.SupportThreadWhereInput =>
  "userId" in person ? { userId: person.userId } : { id: person.threadId, userId: null };

async function messagesOf(threadId: string, forAdmin: boolean): Promise<ChatMessage[]> {
  const rows = await prisma.supportMessage.findMany({
    where: { threadId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: SHOWN,
  });
  const ids = forAdmin
    ? [...new Set(rows.flatMap((m) => (m.fromAdmin && m.authorId ? [m.authorId] : [])))]
    : [];
  const authors = ids.length
    ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  return rows.reverse().map((m) => ({
    id: m.id,
    fromAdmin: m.fromAdmin,
    author: authors.find((a) => a.id === m.authorId)?.name ?? null,
    body: m.body,
    at: m.createdAt.toISOString(),
  }));
}

/** The person's own conversation. Opening it marks the answers as read. */
export async function myChat(person: Person, now = new Date()): Promise<Chat | null> {
  const thread = await prisma.supportThread.findFirst({ where: threadOf(person) });
  if (!thread) return null;
  // An open chat asks every few seconds: write only when it changes something.
  const seen = thread.personReadAt;
  if (!seen || seen < thread.lastMessageAt || now.getTime() - seen.getTime() > ACTIVE_MS / 2)
    await Promise.all([
      prisma.supportThread.update({ where: { id: thread.id }, data: { personReadAt: now } }),
      thread.userId
        ? prisma.notification.updateMany({
            where: {
              userId: thread.userId,
              channel: "IN_APP",
              templateKey: "support.reply",
              readAt: null,
            },
            data: { readAt: now },
          })
        : null,
    ]);
  return { status: thread.status, messages: await messagesOf(thread.id, false) };
}

const tooMany = () =>
  new AppError("RATE_LIMITED", "You sent many messages. Please wait a few minutes.");

/** Returns the thread; a new visitor needs its token to come back to it. */
export async function sendToAdmin(
  person: Person | null,
  input: { body: string; name?: string; contact?: string },
  ip: string | null,
) {
  const { body } = supportMessageSchema.parse(input);
  let thread = person ? await prisma.supportThread.findFirst({ where: threadOf(person) }) : null;
  const isGuest = !person || !("userId" in person);
  const guest =
    isGuest && !thread
      ? supportGuestSchema.parse({ name: input.name ?? "", contact: input.contact ?? "" })
      : null;

  const limits: [string, number, number][] = [
    [`support:${person && "userId" in person ? person.userId : (thread?.id ?? ip)}`, 20, 600],
  ];
  if (guest) limits.push([`support:new:${ip}`, 5, 3600]);
  for (const [key, max, seconds] of limits)
    if (!(await hitRateLimit(key, max, seconds)).allowed) throw tooMany();

  const now = new Date();
  const wasWaiting = thread?.waiting ?? false;
  const state = { status: "OPEN", waiting: true, lastMessageAt: now, personReadAt: now } as const;
  const message = { create: { fromAdmin: false, body, createdAt: now } };
  if (thread)
    thread = await prisma.supportThread.update({
      where: { id: thread.id },
      data: { ...state, messages: message },
    });
  else if (person && "userId" in person) {
    // Two first messages at the same time must end up in one conversation: whoever comes second
    // finds the row that the unique userId kept.
    const { userId } = person;
    await prisma.supportThread.createMany({ data: { userId, ...state }, skipDuplicates: true });
    thread = await prisma.supportThread.update({
      where: { userId },
      data: { ...state, messages: message },
    });
  } else
    thread = await prisma.supportThread.create({
      data: { guestName: guest!.name, guestContact: guest!.contact, ...state, messages: message },
    });

  // One bell for a run of messages, not one for each.
  if (!wasWaiting) {
    const [admins, user] = await Promise.all([
      prisma.membership.findMany({
        where: { role: "SUPER_ADMIN", active: true, user: { status: "ACTIVE" } },
        select: { userId: true },
      }),
      thread.userId ? prisma.user.findUnique({ where: { id: thread.userId } }) : null,
    ]);
    await notifyBell(
      admins.map((a) => a.userId),
      "support.new",
      { name: user ? (user.name ?? formatSlPhone(user.phone)) : (thread.guestName ?? "") },
      `/admin/messages/${thread.id}`,
    );
  }
  return thread;
}

// --- Admin -----------------------------------------------------------------------------------

function onlyAdmin(actor: Actor) {
  if (!can(actor, "admin.all")) throw forbidden();
}

export const SUPPORT_FILTERS = ["waiting", "open", "closed", "all"] as const;
export type SupportFilter = (typeof SUPPORT_FILTERS)[number];

const withPerson = {
  user: {
    select: {
      id: true,
      name: true,
      phone: true,
      farmer: { select: { id: true, agrilinkId: true } },
      memberships: {
        where: { active: true },
        select: { role: true, org: { select: { name: true } } },
      },
    },
  },
} satisfies Prisma.SupportThreadInclude;

export async function searchChats(
  actor: Actor,
  input: { filter?: string; q?: string; page?: number },
  pageSize = 25,
) {
  onlyAdmin(actor);
  const filter = SUPPORT_FILTERS.find((f) => f === input.filter) ?? "waiting";
  const q = input.q?.trim();
  const phone = q ? (normalizeSlPhone(q) ?? q) : "";
  const has = (value: string) => ({ contains: value, mode: "insensitive" as const });
  const where: Prisma.SupportThreadWhereInput = {
    ...(filter === "waiting" ? { waiting: true } : {}),
    ...(filter === "open" ? { status: "OPEN" } : {}),
    ...(filter === "closed" ? { status: "CLOSED" } : {}),
    ...(q
      ? {
          OR: [
            { guestName: has(q) },
            { guestContact: has(phone) },
            { user: { name: has(q) } },
            { user: { phone: has(phone) } },
          ],
        }
      : {}),
  };
  const page = Math.max(1, input.page || 1);
  const [total, waiting, rows] = await Promise.all([
    prisma.supportThread.count({ where }),
    prisma.supportThread.count({ where: { waiting: true } }),
    prisma.supportThread.findMany({
      where,
      // Who has waited longest comes first; elsewhere the newest.
      orderBy: { lastMessageAt: filter === "waiting" ? "asc" : "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { ...withPerson, messages: { orderBy: { createdAt: "desc" }, take: 1 } },
    }),
  ]);
  return { filter, total, waiting, rows, page, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function chatForAdmin(actor: Actor, id: string) {
  onlyAdmin(actor);
  const thread = await prisma.supportThread.findUnique({ where: { id }, include: withPerson });
  if (!thread) throw notFound("Conversation");
  await prisma.notification.updateMany({
    where: { userId: actor.userId, href: `/admin/messages/${id}`, readAt: null },
    data: { readAt: new Date() },
  });
  const chat: Chat = { status: thread.status, messages: await messagesOf(id, true) };
  return { thread, chat };
}

/** Answer. The person gets one SMS until they look; someone who is reading along gets none. */
export async function replyToChat(actor: Actor, id: string, input: { body: string }) {
  onlyAdmin(actor);
  const { body } = supportMessageSchema.parse(input);
  const thread = await prisma.supportThread.findUnique({ where: { id } });
  if (!thread) throw notFound("Conversation");
  const now = new Date();
  const seen = thread.personReadAt;
  const reading = !!seen && now.getTime() - seen.getTime() < ACTIVE_MS;
  const phone = thread.userId ? null : normalizeSlPhone(thread.guestContact ?? "");
  const tell =
    !reading &&
    (!thread.toldAt || (!!seen && seen > thread.toldAt)) &&
    (!!thread.userId || !!phone);
  await prisma.supportThread.update({
    where: { id },
    data: {
      status: "OPEN",
      waiting: false,
      lastMessageAt: now,
      ...(tell ? { toldAt: now } : {}),
      messages: { create: { fromAdmin: true, authorId: actor.userId, body, createdAt: now } },
    },
  });
  const vars = { url: `${env().APP_URL}/messages` };
  if (tell && thread.userId)
    await notify({ template: "support.reply", userId: thread.userId, vars });
  else if (tell && phone)
    await notify({
      template: "support.replyGuest",
      phone,
      vars: { url: `${env().APP_URL}/contact/chat/${guestToken(id)}` },
    });
  // They may just have closed the page: the bell keeps the answer until they look.
  else if (reading && thread.userId) await notifyBell([thread.userId], "support.reply", vars);
  return { told: tell };
}

export async function setChatStatus(actor: Actor, id: string, status: "OPEN" | "CLOSED") {
  onlyAdmin(actor);
  await prisma.$transaction(async (tx) => {
    const before = await tx.supportThread.findUnique({ where: { id } });
    if (!before) throw notFound("Conversation");
    await tx.supportThread.update({
      where: { id },
      data: { status, ...(status === "CLOSED" ? { waiting: false } : {}) },
    });
    await audit(tx, {
      actor,
      action: status === "CLOSED" ? "support.closed" : "support.reopened",
      entity: "SupportThread",
      entityId: id,
      before: { status: before.status },
      after: { status },
    });
  });
}
