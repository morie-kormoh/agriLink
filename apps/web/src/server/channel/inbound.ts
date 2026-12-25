import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import { t, toGsm, translateText } from "@agrilink/i18n";
import { formatLe } from "@agrilink/validation";
import type { Actor } from "@agrilink/validation/permissions";
import { farmerLoanOverview } from "../credit/loans";
import { env } from "../env";
import { AppError } from "../errors";
import { notify } from "../notify/service";
import { getMyPassport } from "../passport/service";
import { hitRateLimit } from "../rate-limit";
import { getSavingsSummary } from "../savings/service";
import { acknowledgePurchase } from "../trade/purchases";
import { channelUser } from "./actor";
import { balanceVars } from "./ussd";

type Keyword = "BAL" | "SAVE" | "LOAN" | "SCORE" | "HELP";

/** English and Krio words people send (accents removed, capitals). */
const WORDS: Record<string, Keyword> = {
  BAL: "BAL",
  BALANCE: "BAL",
  BALANS: "BAL",
  MONEY: "BAL",
  MONI: "BAL",
  SAVE: "SAVE",
  SAVING: "SAVE",
  SAVINGS: "SAVE",
  SEV: "SAVE",
  LOAN: "LOAN",
  LOANS: "LOAN",
  LON: "LOAN",
  SCORE: "SCORE",
  SKO: "SCORE",
  HELP: "HELP",
  EP: "HELP",
  EPMI: "HELP",
};

/**
 * One SMS from a phone: "1"/"2 reason" answers a purchase receipt, a keyword asks for information,
 * anything else gets a short help. The aggregator may deliver the same SMS twice: it is handled once.
 */
export async function handleInboundSms(sms: {
  from: string;
  to?: string | null;
  text: string;
  providerRef?: string | null;
}): Promise<{ handledAs: string; ref?: string; error?: string }> {
  let row;
  try {
    row = await prisma.inboundSms.create({
      data: {
        from: sms.from,
        to: sms.to ?? null,
        text: sms.text.slice(0, 500),
        providerRef: sms.providerRef || null,
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return { handledAs: "DUPLICATE" };
    throw e;
  }
  const result = await answer(sms.from, sms.text.trim());
  await prisma.inboundSms.update({
    where: { id: row.id },
    data: { handledAs: result.handledAs, processedAt: new Date() },
  });
  return result;
}

async function answer(from: string, text: string) {
  // Also stops two machines from answering each other for ever.
  const rl = await hitRateLimit(`sms-in:${from}`, 20, 3600);
  if (!rl.allowed) return { handledAs: "RATE_LIMITED" };

  const m = text.match(/^([12])\b\s*(.*)$/s);
  if (m) return purchaseReply(from, m[1] as "1" | "2", m[2]?.trim() || null);

  const word =
    toGsm(text)
      .toUpperCase()
      .match(/[A-Z]+/)?.[0] ?? "";
  const keyword = Object.hasOwn(WORDS, word) ? WORDS[word]! : null;
  const ussd = env().USSD_CODE;
  if (!keyword) {
    await notify({ phone: from, template: "reply.unknown", vars: { ussd } });
    return { handledAs: "UNKNOWN" };
  }
  const me = await channelUser(from);
  const actor = me && me.user.status === "ACTIVE" ? me.actorFor("FARMER") : null;
  if (keyword === "HELP" || !actor?.farmerId) {
    await notify({ phone: from, template: "reply.help", vars: { ussd } });
    return { handledAs: "KEYWORD_HELP" };
  }
  await sendInfo(keyword, actor, actor.farmerId, ussd);
  return { handledAs: `KEYWORD_${keyword}` };
}

async function purchaseReply(from: string, reply: "1" | "2", reason: string | null) {
  try {
    const r = await acknowledgePurchase({ phone: from }, reply, { reason });
    if (r.result === "CONFIRMED") {
      await notify({ phone: from, template: "purchase.confirmed", vars: { ref: r.ref ?? "" } });
      return { handledAs: "PURCHASE_ACK", ref: r.ref };
    }
    return { handledAs: "PURCHASE_DISPUTE", ref: r.ref };
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    await notify({
      phone: from,
      template: "reply.problem",
      vars: { message: { en: e.message, kri: translateText("kri", e.message) } },
    });
    return { handledAs: "PURCHASE_ACK_FAILED", error: e.message };
  }
}

async function sendInfo(
  keyword: Exclude<Keyword, "HELP">,
  actor: Actor,
  farmerId: string,
  ussd: string,
) {
  const { userId } = actor;
  if (keyword === "BAL")
    return notify({
      userId,
      template: "reply.balance",
      vars: await balanceVars(actor, farmerId),
    });
  if (keyword === "SAVE") {
    const { accounts } = await getSavingsSummary(actor, farmerId);
    const list = accounts
      .filter((a) => a.status === "ACTIVE")
      .slice(0, 3)
      .map((a) => `${a.product.name} ${formatLe(a.balanceLe.toFixed(2))}`)
      .join("; ");
    return notify({ userId, template: "reply.savings", vars: { list: list || "none", ussd } });
  }
  if (keyword === "LOAN") {
    const { loans } = await farmerLoanOverview(actor);
    const open = loans.filter(
      (l) =>
        Number(l.outstandingLe) > 0 &&
        ["DISBURSED", "REPAYING", "LATE", "DEFAULTED", "RESTRUCTURED"].includes(l.status),
    );
    const lines = (words: string) =>
      open
        .slice(0, 2)
        .map((l) => {
          const due = l.dueDate?.toLocaleDateString("en-GB", { timeZone: "UTC" }) ?? "-";
          return `${l.ref}: ${formatLe(l.outstandingLe)} ${words} ${due}`;
        })
        .join("; ");
    return notify({
      userId,
      template: "reply.loan",
      vars: {
        list: open.length ? { en: lines("to repay by"), kri: lines("fɔ pe bifo") } : "none",
        ussd,
      },
    });
  }
  const { score } = await getMyPassport(actor);
  const band = `band.${score?.band}`;
  return notify({
    userId,
    template: "reply.score",
    vars: {
      score: score ? String(score.score) : "none",
      band: score ? { en: t("en", band), kri: t("kri", band) } : "-",
      ussd,
    },
  });
}
