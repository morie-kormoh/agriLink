import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import type { HandleResult, SessionStore } from "@agrilink/ussd-menu";
import { normalizeSlPhone } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { forbidden } from "../errors";

type Log = NonNullable<HandleResult["log"]>;
const TIMEOUT_MS = 180_000;
const PAGE = 30;

/** Session store in PostgreSQL, for the browser simulator (the gateway service uses Redis). */
export const dbSessionStore: SessionStore = {
  async get<T>(key: string) {
    const row = await prisma.ussdSessionState.findUnique({ where: { key } });
    return row && row.expiresAt > new Date() ? (row.data as T) : null;
  },
  async set(key, value, ttlSec) {
    const data = value as Prisma.InputJsonValue;
    const expiresAt = new Date(Date.now() + ttlSec * 1000);
    await prisma.ussdSessionState.upsert({
      where: { key },
      create: { key, data, expiresAt },
      update: { data, expiresAt },
    });
  },
  async del(key) {
    await prisma.ussdSessionState.deleteMany({ where: { key } });
  },
  async lock(key, ttlSec) {
    const rows = await prisma.$queryRaw<unknown[]>`
      INSERT INTO "UssdSessionState" ("key", "data", "expiresAt")
      VALUES (${key}, '{}'::jsonb, ${new Date(Date.now() + ttlSec * 1000)})
      ON CONFLICT ("key") DO UPDATE SET "expiresAt" = EXCLUDED."expiresAt"
        WHERE "UssdSessionState"."expiresAt" < ${new Date()}
      RETURNING "key"`;
    return rows.length === 1;
  },
};

/** Keep the session for support and numbers. Steps can arrive out of order: the longest list wins. */
export async function saveUssdLog(log: Log) {
  const data = {
    steps: log.steps as unknown as Prisma.InputJsonValue,
    stepCount: log.steps.length,
    outcome: log.outcome,
    lastState: log.lastState,
    durationMs: log.durationMs,
  };
  const update = () =>
    prisma.ussdSessionLog.updateMany({
      where: { sessionId: log.sessionId, phone: log.phone, stepCount: { lte: log.steps.length } },
      data,
    });
  if ((await update()).count) return;
  try {
    await prisma.ussdSessionLog.create({
      data: { sessionId: log.sessionId, phone: log.phone, ...data },
    });
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    await update();
  }
}

/** Sessions without an answer for 3 minutes were dropped; expired simulator state is deleted. */
export async function closeUssdSessions(now = new Date()) {
  const [timedOut, removed] = await prisma.$transaction([
    prisma.ussdSessionLog.updateMany({
      where: { outcome: null, updatedAt: { lt: new Date(now.getTime() - TIMEOUT_MS) } },
      data: { outcome: "TIMEOUT" },
    }),
    prisma.ussdSessionState.deleteMany({ where: { expiresAt: { lt: now } } }),
  ]);
  return { timedOut: timedOut.count, removed: removed.count };
}

/** Admin: session log with the numbers of the last 7 days. */
export async function searchUssdSessions(
  actor: Actor,
  filter: { phone?: string; outcome?: string; page?: number } = {},
) {
  if (!can(actor, "admin.all")) throw forbidden();
  await closeUssdSessions();
  const digits = filter.phone?.replace(/\D/g, "");
  const where: Prisma.UssdSessionLogWhereInput = {
    ...(digits
      ? { phone: normalizeSlPhone(filter.phone!) ?? { contains: digits.replace(/^0/, "") } }
      : {}),
    ...(filter.outcome === "OPEN"
      ? { outcome: null }
      : filter.outcome
        ? { outcome: filter.outcome }
        : {}),
  };
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const week = { createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } };
  const [rows, total, byOutcome, avg, dropped] = await Promise.all([
    prisma.ussdSessionLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
    }),
    prisma.ussdSessionLog.count({ where }),
    prisma.ussdSessionLog.groupBy({ by: ["outcome"], where: week, _count: true }),
    prisma.ussdSessionLog.aggregate({ where: week, _avg: { stepCount: true } }),
    prisma.ussdSessionLog.groupBy({
      by: ["lastState"],
      where: { ...week, outcome: "TIMEOUT" },
      _count: true,
      orderBy: { _count: { lastState: "desc" } },
      take: 3,
    }),
  ]);
  const n = (o: string | null) => byOutcome.find((x) => x.outcome === o)?._count ?? 0;
  const closed = n("COMPLETED") + n("TIMEOUT") + n("ERROR");
  return {
    rows: rows.map((r) => ({
      ...r,
      steps: r.steps as { state: string; input: string; at: string }[],
    })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PAGE)),
    week: {
      sessions: closed + n(null),
      completed: n("COMPLETED"),
      timeouts: n("TIMEOUT"),
      errors: n("ERROR"),
      completionPct: closed ? Math.round((n("COMPLETED") / closed) * 100) : null,
      avgSteps: avg._avg.stepCount ? Math.round(avg._avg.stepCount * 10) / 10 : 0,
      droppedAt: dropped.map((d) => ({ state: d.lastState ?? "-", count: d._count })),
    },
  };
}
