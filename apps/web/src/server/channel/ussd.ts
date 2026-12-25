import "server-only";
import { prisma } from "@agrilink/db";
import { disclosure, formatVoucherCode } from "@agrilink/finance";
import { t, translateText } from "@agrilink/i18n";
import {
  type ActionInput,
  type ActionName,
  type ActionOutput,
  type ChannelApi,
  type ChannelContext,
  ChannelError,
  type UssdRole,
} from "@agrilink/ussd-menu";
import {
  COST_TYPES,
  currentSeason,
  formatLe,
  formatSlPhone,
  registerFarmerSchema,
} from "@agrilink/validation";
import type { Actor } from "@agrilink/validation/permissions";
import { z, ZodError } from "zod";
import { setPin, verifyPinForUser } from "../auth/pin";
import { dealerRedemptions, listCatalogue } from "../credit/dealers";
import { acceptOffer, farmerLoanOverview } from "../credit/loans";
import {
  lookupVoucher,
  redeemVoucher,
  requestRedemptionOtp,
  sendVoucherSms,
} from "../credit/vouchers";
import { env } from "../env";
import { AppError, forbidden, notFound } from "../errors";
import { registerFarmer } from "../farmers/service";
import { findFarmerByIdOrPhone, scopedFarmer } from "../finance/common";
import { enrolPolicy, myInsurance } from "../insurance/policies";
import { notify } from "../notify/service";
import { respondConsent } from "../passport/consent";
import { getMyPassport } from "../passport/service";
import { paymentMode } from "../payments/adapters";
import { createCollection } from "../payments/collections";
import { farmerStatement } from "../payments/service";
import { hitRateLimit } from "../rate-limit";
import { addRecord, getSeasonOverview } from "../records/service";
import {
  getSavingsSummary,
  previewEarlyWithdrawal,
  requestEarlyWithdrawal,
  updateAutoSave,
} from "../savings/service";
import { type ChannelUser, channelUser } from "./actor";

/**
 * What the USSD menus can do (module 09). Everything goes through the same services as the app,
 * with the same permission checks and PIN rules; nothing here moves money by itself.
 */
const PIN_FRESH_MS = 3 * 60_000;
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const both = (key: string, vars?: Record<string, string | number>) => ({
  en: t("en", key, vars),
  kri: t("kri", key, vars),
});
const id = z.string().min(1).max(64);
const money = z.string().regex(/^\d{1,9}(\.\d{1,2})?$/);

interface Req {
  phone: string;
  role: UssdRole | null;
  me: ChannelUser | null;
}

function user(r: Req): ChannelUser {
  if (!r.me) throw forbidden("Please register first.");
  return r.me;
}

function as(r: Req, role: UssdRole): Actor {
  const actor = r.role === role ? user(r).actorFor(role) : null;
  if (!actor) throw forbidden();
  return actor;
}

function farmer(r: Req): { actor: Actor; farmerId: string } {
  const actor = as(r, "FARMER");
  if (!actor.farmerId) throw forbidden();
  return { actor, farmerId: actor.farmerId };
}

const pinMark = (userId: string) => `pin-ok:${userId}`;

type Handlers = {
  [A in ActionName]: (r: Req, input: ActionInput<A>) => Promise<ActionOutput<A>>;
};

const HANDLERS: Handlers = {
  async me(r) {
    const m = r.me;
    const f = m?.farmer;
    const org = m?.contexts.find((c) => c.role === "AGRO_DEALER")?.orgName;
    return {
      registered: !!m?.contexts.length,
      blocked: m?.user.status === "SUSPENDED",
      name: f?.fullName ?? m?.user.name ?? org ?? "",
      locale: m?.user.locale === "kri" ? "kri" : "en",
      pinSet: !!m?.user.pinHash,
      roles: m?.roles ?? [],
      agrilinkId: f?.agrilinkId ?? null,
      coop: f?.cooperative?.name ?? null,
      wallet: f?.wallets[0] ? formatSlPhone(f.wallets[0].msisdn) : null,
    };
  },
  async setLocale(r, input) {
    const { locale } = z.object({ locale: z.enum(["en", "kri"]) }).parse(input);
    await prisma.user.update({ where: { id: user(r).user.id }, data: { locale } });
    return null;
  },
  async verifyPin(r, input) {
    const { pin } = z.object({ pin: z.string().max(10) }).parse(input);
    const userId = user(r).user.id;
    const c = await verifyPinForUser(userId, pin);
    if (!c.ok) return { ok: false, locked: c.locked, remaining: c.remaining };
    const expiresAt = new Date(Date.now() + PIN_FRESH_MS);
    await prisma.ussdSessionState.upsert({
      where: { key: pinMark(userId) },
      create: { key: pinMark(userId), data: {}, expiresAt },
      update: { expiresAt },
    });
    return { ok: true, locked: false, remaining: 0 };
  },
  async setPin(r, input) {
    const { user: u } = user(r);
    const { pin } = z.object({ pin: z.string().regex(/^\d{4,5}$/) }).parse(input);
    // Changing a PIN: the current one was checked on an earlier screen. The mark works once.
    const verified = await prisma.ussdSessionState.deleteMany({
      where: { key: pinMark(u.id), expiresAt: { gt: new Date() } },
    });
    await setPin(u.id, pin, null, { currentVerified: verified.count === 1 });
    return null;
  },

  async balance(r) {
    const { actor, farmerId } = farmer(r);
    const s = await farmerStatement(actor, farmerId);
    return {
      totalLe: s.totalReceivedLe,
      payments: s.entries
        .filter((e) => e.creditLe.gt(0))
        .slice(0, 3)
        .map((e) => ({ date: e.createdAt.toISOString(), amountLe: e.creditLe.toFixed(2) })),
    };
  },
  async sales(r) {
    const { farmerId } = farmer(r);
    const rows = await prisma.purchase.findMany({
      where: { farmerId, status: { not: "CANCELLED" } },
      orderBy: { recordedAt: "desc" },
      take: 3,
      include: { crop: { select: { name: true } } },
    });
    return rows.map((p) => ({
      date: p.recordedAt.toISOString(),
      crop: p.crop.name,
      qty: `${Number(p.quantity)} ${p.unit}`,
      netLe: p.netLe.toFixed(2),
      paid: p.status === "PAID",
    }));
  },
  async statementSms(r) {
    const { actor, farmerId } = farmer(r);
    await limitSms(r);
    await notify({
      userId: actor.userId,
      template: "reply.balance",
      vars: await balanceVars(actor, farmerId),
    });
    return null;
  },

  async savings(r) {
    const { actor, farmerId } = farmer(r);
    const s = await getSavingsSummary(actor, farmerId);
    return {
      accounts: s.accounts
        .filter((a) => a.status === "ACTIVE")
        .map((a) => ({
          id: a.id,
          name: a.product.name,
          balanceLe: a.balanceLe.toFixed(2),
          availableLe: a.availableLe,
          pct: a.autoSavePaused ? 0 : Number(a.autoSavePct ?? 0),
          minPct: Number(a.product.minPct ?? 1),
          maxPct: Number(a.product.maxPct ?? 50),
          unlocks: iso(a.lockedUntil),
          early: a.product.earlyWithdrawalAllowed && a.earlyWithdrawalSeason !== currentSeason(),
        })),
      groups: s.groups.map((g) => ({ name: g.name, totalLe: g.myTotalLe })),
    };
  },
  async savePct(r, input) {
    const { actor } = farmer(r);
    const { accountId, pct, pin } = input;
    await updateAutoSave(actor, id.parse(accountId), { pct, paused: false, pin });
    return null;
  },
  async earlyPreview(r, input) {
    const { actor } = farmer(r);
    const amountLe = money.parse(input.amountLe);
    const q = await previewEarlyWithdrawal(actor, id.parse(input.accountId), amountLe);
    return { feeLe: q.feeLe, netLe: q.netLe };
  },
  async earlyWithdraw(r, input) {
    const { actor } = farmer(r);
    const { accountId, amountLe, pin } = input;
    await requestEarlyWithdrawal(actor, id.parse(accountId), { amountLe, pin });
    return null;
  },

  async loans(r) {
    const { actor } = farmer(r);
    const { loans } = await farmerLoanOverview(actor);
    const open = loans.filter((l) =>
      ["DISBURSED", "REPAYING", "LATE", "DEFAULTED", "RESTRUCTURED"].includes(l.status),
    );
    const voucher = loans
      .map((l) => l.voucher)
      .find(
        (v) =>
          v &&
          (v.status === "ISSUED" || v.status === "PARTIALLY_REDEEMED") &&
          v.expiresAt > new Date(),
      );
    return {
      offers: loans
        .filter((l) => l.status === "OFFERED")
        .map((l) => ({
          id: l.id,
          ref: l.ref,
          lender: l.product.lenderOrg.name,
          amountLe: l.requestedLe.toFixed(2),
          ...offerTerms(l, user(r).user.locale),
        })),
      open: open
        .filter((l) => Number(l.outstandingLe) > 0)
        .map((l) => ({
          id: l.id,
          ref: l.ref,
          lender: l.product.lenderOrg.name,
          leftLe: l.outstandingLe,
          due: iso(l.dueDate),
        })),
      waiting: loans
        .filter((l) => ["APPLIED", "ACCEPTED", "APPROVED"].includes(l.status))
        .map((l) => ({ ref: l.ref, lender: l.product.lenderOrg.name })),
      voucher: voucher
        ? {
            code: formatVoucherCode(voucher.code),
            leftLe: voucher.remainingLe.toFixed(2),
            expires: voucher.expiresAt.toISOString(),
          }
        : null,
    };
  },
  async acceptLoan(r, input) {
    const { actor } = farmer(r);
    await acceptOffer(actor, id.parse(input.loanId), { pin: input.pin }, "USSD");
    return null;
  },
  async repayLoan(r, input) {
    const { actor } = farmer(r);
    if (paymentMode() !== "tenkipay")
      throw new AppError(
        "CONFLICT",
        "Paying by phone is not switched on yet. Please repay at your lender or co-op.",
      );
    await limitSms(r);
    await createCollection(actor, {
      purpose: "LOAN_REPAYMENT",
      targetId: id.parse(input.loanId),
      amountLe: money.parse(input.amountLe),
    });
    return null;
  },
  async voucherSms(r) {
    const { farmerId } = farmer(r);
    const v = await prisma.inputVoucher.findFirst({
      where: {
        farmerId,
        status: { in: ["ISSUED", "PARTIALLY_REDEEMED"] },
        expiresAt: { gt: new Date() },
      },
      orderBy: { expiresAt: "desc" },
    });
    if (!v) throw notFound("Voucher");
    await limitSms(r);
    await sendVoucherSms(v.id);
    return null;
  },

  async insurance(r) {
    const { actor } = farmer(r);
    const { policies, offers } = await myInsurance(actor);
    const kri = user(r).user.locale === "kri";
    return {
      covers: policies
        .filter((p) => ["QUOTED", "ACTIVE", "CLAIMED"].includes(p.status))
        .slice(0, 5)
        .map((p) => ({
          name: p.product.name,
          status: both(`insurance.status.${p.status}`),
          maxLe: p.sumInsuredLe.toFixed(2),
          from: p.coverFrom.toISOString(),
          to: p.coverTo.toISOString(),
          owed:
            p.status === "QUOTED" && !p.loan
              ? {
                  leftLe: p.premiumLe.minus(p.premiumPaidLe).toFixed(2),
                  before: p.product.enrolBy.toISOString(),
                }
              : null,
        })),
      offers: offers.map((o) => ({
        id: o.productId,
        name: o.name,
        premiumLe: o.premiumLe,
        terms: kri ? o.kri : o.en,
      })),
    };
  },
  async buyInsurance(r, input) {
    const { actor } = farmer(r);
    await enrolPolicy(actor, { productId: id.parse(input.productId), pin: input.pin }, "USSD");
    return null;
  },

  async score(r) {
    const { actor } = farmer(r);
    const { score } = await getMyPassport(actor);
    if (!score) return null;
    const factors = score.factors as unknown as {
      tip: { key: string; params?: Record<string, string | number> } | null;
    }[];
    const tip = factors.find((f) => f.tip)?.tip;
    return {
      score: score.score,
      band: both(`band.${score.band}`),
      tip: tip ? both(`passport.tips.${tip.key}`, tip.params ?? {}) : null,
    };
  },
  async consents(r) {
    const { farmerId } = farmer(r);
    const [pending, views] = await Promise.all([
      prisma.consentRequest.findMany({
        where: { farmerId, status: "REQUESTED" },
        orderBy: { createdAt: "desc" },
        take: 12,
        include: { requesterOrg: { select: { name: true } } },
      }),
      prisma.passportAccessLog.findMany({
        where: { farmerId },
        orderBy: { viewedAt: "desc" },
        take: 4,
        include: { consent: { include: { requesterOrg: { select: { name: true } } } } },
      }),
    ]);
    return {
      pending: pending.map((c) => ({
        id: c.id,
        org: c.requesterOrg.name,
        scope: both(`consentScope.${c.scope}`),
        purpose: c.purpose,
        months: c.durationMonths,
      })),
      viewers: views.map((v) => ({
        org: v.consent.requesterOrg.name,
        date: v.viewedAt.toISOString(),
      })),
    };
  },
  async respondConsent(r, input) {
    const { actor } = farmer(r);
    const decision = input.grant === true ? "GRANT" : "DECLINE";
    await respondConsent(actor, id.parse(input.id), { decision, pin: input.pin }, "USSD");
    return null;
  },

  async addExpense(r, input) {
    const { actor, farmerId } = farmer(r);
    const type = z.enum(COST_TYPES).parse(input.type);
    await addRecord(actor, farmerId, { type, amountLe: money.parse(input.amountLe) }, "USSD");
    return null;
  },
  async crops(r) {
    const crops = await prisma.crop.findMany({ where: { active: true }, orderBy: { name: "asc" } });
    const farmerId = r.role === "FARMER" ? r.me?.farmer?.id : undefined;
    const mine = farmerId
      ? await prisma.cropCycle.findMany({
          where: { plot: { farmerId } },
          select: { cropId: true },
          distinct: ["cropId"],
        })
      : [];
    const own = (c: { id: string }) => mine.some((m) => m.cropId === c.id);
    return [...crops.filter(own), ...crops.filter((c) => !own(c))].map((c) => ({
      id: c.id,
      name: c.name,
    }));
  },
  async addHarvest(r, input) {
    const { actor, farmerId } = farmer(r);
    await addRecord(
      actor,
      farmerId,
      {
        type: "HARVEST",
        cropId: id.parse(input.cropId),
        quantity: money.parse(input.kg),
        unit: "kg",
      },
      "USSD",
    );
    return null;
  },
  async season(r) {
    const { actor, farmerId } = farmer(r);
    const { totals } = await getSeasonOverview(actor, farmerId);
    return {
      season: currentSeason(),
      spentLe: String(totals.totalCostLe),
      soldLe: String(totals.totalSalesLe),
      netLe: String(totals.netLe),
      kg: String(Number(totals.harvestKg)),
    };
  },
  async help(r) {
    const coop = r.me?.farmer?.cooperative;
    return {
      coop: coop?.name ?? null,
      phone: coop?.phone ? formatSlPhone(coop.phone) : null,
    };
  },

  async districts() {
    return prisma.district.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  },
  async chiefdoms(_r, input) {
    return prisma.chiefdom.findMany({
      where: { districtId: id.parse(input.districtId) },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
  },
  async agents(_r, input) {
    const rows = await prisma.membership.findMany({
      where: {
        role: "AGENT",
        active: true,
        user: { status: "ACTIVE" },
        org: { active: true, districtId: id.parse(input.districtId) },
      },
      take: 3,
      include: { user: { select: { name: true, phone: true } }, org: { select: { name: true } } },
    });
    return rows.map((m) => ({
      name: m.user.name ?? m.org.name,
      phone: formatSlPhone(m.user.phone),
    }));
  },
  async register(r, input) {
    let actor: Actor;
    const phone = r.role === "AGENT" ? input.phone : r.phone;
    if (r.role === "AGENT") actor = as(r, "AGENT");
    else {
      if (r.me?.contexts.length)
        throw new AppError("CONFLICT", "This phone is already registered.");
      const rl = await hitRateLimit(`ussd-register:${r.phone}`, 5, 24 * 3600);
      if (!rl.allowed) throw new AppError("RATE_LIMITED", "Too many attempts. Try again tomorrow.");
      const u = await prisma.user.upsert({
        where: { phone: r.phone },
        create: { phone: r.phone, phoneVerified: true },
        update: {},
      });
      actor = { userId: u.id, role: "FARMER", orgId: null };
    }
    const data = registerFarmerSchema.parse({
      ...input,
      phone,
      season: currentSeason(),
      consentToRegister: true, // the menu asks for it first
    });
    const { farmer: f, created } = await registerFarmer(actor, data, "USSD");
    if (created && r.role !== "AGENT")
      await prisma.user.update({ where: { id: actor.userId }, data: { name: f.fullName } });
    return { agrilinkId: f.agrilinkId };
  },

  async voucherLookup(r, input) {
    const actor = as(r, "AGRO_DEALER");
    // Guessing codes from a phone must not pay off.
    const rl = await hitRateLimit(`ussd-voucher:${actor.userId}`, 30, 15 * 60);
    if (!rl.allowed) throw new AppError("RATE_LIMITED", "Too many attempts. Try again later.");
    const v = await lookupVoucher(actor, z.string().max(20).parse(input.code));
    return { farmer: v.farmerName, leftLe: v.remainingLe };
  },
  async dealerItems(r, input) {
    const actor = as(r, "AGRO_DEALER");
    const [v, items] = await Promise.all([
      lookupVoucher(actor, z.string().max(20).parse(input.code)),
      listCatalogue(actor, { activeOnly: true }),
    ]);
    return items
      .filter(
        (i) =>
          (!v.allowedCategories.length || v.allowedCategories.includes(i.category)) &&
          i.unitPriceLe.lte(v.remainingLe),
      )
      .slice(0, 30)
      .map((i) => ({ id: i.id, name: i.name, priceLe: i.unitPriceLe.toFixed(2) }));
  },
  async redeemOtp(r, { code, itemId, qty }) {
    const actor = as(r, "AGRO_DEALER");
    const q = await requestRedemptionOtp(actor, { code, items: [{ itemId, qty }] });
    return { amountLe: q.amountLe };
  },
  async redeem(r, { code, itemId, qty, otp, clientRef }) {
    const actor = as(r, "AGRO_DEALER");
    const d = await redeemVoucher(actor, { code, items: [{ itemId, qty }], otp, clientRef });
    return { ref: d.ref, amountLe: d.amountLe.toFixed(2) };
  },
  async redemptions(r) {
    const { items, totals } = await dealerRedemptions(as(r, "AGRO_DEALER"));
    const day = new Date().toISOString().slice(0, 10);
    const today = items.filter((i) => i.createdAt.toISOString().startsWith(day));
    return {
      today: {
        count: today.length,
        amountLe: today.reduce((s, i) => s + Number(i.amountLe), 0).toFixed(2),
      },
      settledLe: totals.settledLe,
      pendingLe: totals.pendingLe,
    };
  },

  async farmerStatus(r, input) {
    const actor = as(r, "AGENT");
    const found = await findFarmerByIdOrPhone(prisma, z.string().max(40).parse(input.q));
    // The same answer for "doesn't exist" and "not yours".
    const f = found && (await scopedFarmer(prisma, actor, found.id).catch(() => null));
    if (!f)
      throw new AppError("VALIDATION", "Not found among your farmers. Check the number or the ID.");
    const wallet = await prisma.wallet.count({ where: { farmerId: f.id } });
    return {
      name: f.fullName,
      id: f.agrilinkId,
      status: t(user(r).user.locale, `farmerStatus.${f.status}`),
      wallet: wallet > 0,
    };
  },
  async agentStats(r) {
    const { userId } = as(r, "AGENT");
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [month, total] = await Promise.all([
      prisma.farmer.count({ where: { registeredById: userId, createdAt: { gte: start } } }),
      prisma.farmer.count({ where: { registeredById: userId } }),
    ]);
    return { month, total };
  },
};

type LoanRow = Awaited<ReturnType<typeof farmerLoanOverview>>["loans"][number];

/** The terms saved with the offer; in Krio when the product still has the same terms. */
function offerTerms(l: LoanRow, locale: string) {
  const saved = l.disclosure as { totalLe: string; dueDate: string; lines: string[] };
  const kri =
    locale === "kri" &&
    disclosure(
      {
        lenderName: l.product.lenderOrg.name,
        productName: l.product.name,
        principalLe: l.requestedLe.toFixed(2),
        flatFeePct: l.product.flatFeePct.toString(),
        maxRepaymentPctPerSale: l.product.maxRepaymentPctPerSale.toString(),
        dueDate: new Date(saved.dueDate),
        voucherValidDays: l.product.voucherValidDays,
      },
      "kri",
    );
  const same = kri && Number(kri.totalLe) === Number(saved.totalLe);
  return { totalLe: String(saved.totalLe), terms: same ? kri.lines : saved.lines };
}

/** SMS cost money: a phone gets at most 6 on request per hour. */
async function limitSms(r: Req) {
  const rl = await hitRateLimit(`ussd-sms:${r.phone}`, 6, 3600);
  if (!rl.allowed)
    throw new AppError("RATE_LIMITED", "You asked for many SMS. Please try again in an hour.");
}

/** Variables of the "reply.balance" SMS (also used for the SMS keyword BAL). */
export async function balanceVars(actor: Actor, farmerId: string) {
  const s = await farmerStatement(actor, farmerId);
  const last = s.entries
    .filter((e) => e.creditLe.gt(0))
    .slice(0, 3)
    .map((e) => {
      const d = e.createdAt.toISOString();
      return `${d.slice(8, 10)}/${d.slice(5, 7)} ${formatLe(e.creditLe.toFixed(2))}`;
    });
  return {
    name: s.farmer.fullName.split(" ")[0]!,
    total: formatLe(s.totalReceivedLe),
    last: last.join("; ") || "none",
    ussd: env().USSD_CODE,
  };
}

export const isUssdAction = (name: string): name is ActionName => Object.hasOwn(HANDLERS, name);

/** Run one action for the phone that is calling. Refusals come back in the person's language. */
export async function runUssdAction<A extends ActionName>(
  action: A,
  ctx: ChannelContext,
  input: ActionInput<A>,
): Promise<ActionOutput<A>> {
  try {
    const me = await channelUser(ctx.phone);
    if (action !== "me" && me?.user.status === "SUSPENDED") throw forbidden();
    const handler = HANDLERS[action] as Handlers[A];
    return await handler({ phone: ctx.phone, role: ctx.role, me }, input);
  } catch (e) {
    if (e instanceof AppError) throw new ChannelError(e.code, translateText(ctx.locale, e.message));
    if (e instanceof ZodError)
      throw new ChannelError(
        "VALIDATION",
        translateText(ctx.locale, e.issues[0]?.message ?? "Check your answer and try again."),
      );
    throw e;
  }
}

/** The menus calling the services directly (browser simulator). */
export const directChannelApi: ChannelApi = { call: runUssdAction };
