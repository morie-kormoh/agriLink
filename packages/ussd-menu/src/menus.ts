import { normalizeSlPhone } from "@agrilink/validation";
import type { ActionOutput, Locale } from "./channel";
import { PIN_OK_MS } from "./session";
import type { Ctx, Option, Outcome, State } from "./state";
import type { TextKey } from "./texts";

/**
 * All USSD screens. A state shows a text with options, or asks for one input.
 * A name starting with HOME_ is a main menu; "@…" targets are handled by the engine.
 */

/** "1,500" / "Le 1500" → "1500.00"; null when it isn't an amount above 0. */
function amount(value: string): string | null {
  const v = value.replace(/[,\s]/g, "").replace(/^le/i, "");
  return /^\d{1,9}(\.\d{1,2})?$/.test(v) && Number(v) > 0 ? Number(v).toFixed(2) : null;
}

const isPin = (v: string) => /^\d{4,5}$/.test(v);

/** Ask for the PIN to confirm an action; a wrong PIN can be tried again. */
function confirmWithPin(
  text: (ctx: Ctx) => string,
  act: (ctx: Ctx, pin: string) => Promise<string>,
): State {
  return {
    secret: true,
    view: (ctx) => ({ text: text(ctx) }),
    input: async (ctx, pin) => {
      if (!isPin(pin)) return { again: ctx.t("pinFormat") };
      return { end: await act(ctx, pin) };
    },
  };
}

function menu(title: (ctx: Ctx) => string, items: [TextKey, string][]): State {
  return {
    view: (ctx) => ({
      text: title(ctx),
      options: items.map(([key, go]) => ({ label: ctx.t(key), go })),
    }),
  };
}

/** Remember a list item's fields under the given names. */
const pick = (label: string, go: string, set: Record<string, unknown>): Option => ({
  label,
  go,
  set,
});

const language = (first: boolean, next: string): State => ({
  view: (ctx) => ({
    text: first ? ctx.t("lang") : ctx.t("prLang"),
    options: (["en", "kri"] as const).map((l) =>
      pick(ctx.t(l === "en" ? "langEn" : "langKri"), next, { locale: l }),
    ),
  }),
});

type Cover = ActionOutput<"insurance">["offers"][number];
type Account = ActionOutput<"savings">["accounts"][number];

const FARMER: Record<string, State> = {
  HOME_FARMER: {
    view: (ctx) => ({
      text: ctx.t("home", { name: ctx.me.name.split(" ")[0]!.slice(0, 20) }),
      options: [
        { label: ctx.t("mMoney"), go: "MONEY" },
        { label: ctx.t("mSavings"), go: "SAVINGS" },
        { label: ctx.t("mLoans"), go: "LOANS" },
        { label: ctx.t("mFarm"), go: "FARM" },
        { label: ctx.t("mScore"), go: "SCORE" },
        { label: ctx.t("mProfile"), go: "PROFILE" },
        { key: "0", label: ctx.t("mHelp"), go: "HELP" },
      ],
    }),
  },

  // 1 My Money
  MONEY: menu(
    (c) => c.t("mMoney"),
    [
      ["moneyBalance", "MONEY_BALANCE"],
      ["moneySales", "MONEY_SALES"],
      ["moneySms", "MONEY_SMS"],
    ],
  ),
  MONEY_BALANCE: {
    pin: true,
    view: async (ctx) => {
      const b = await ctx.call("balance", {});
      const last = b.payments.map((p) => `${ctx.day(p.date)} ${ctx.le(p.amountLe)}`);
      return {
        text: [
          ctx.t("balance", { total: ctx.le(b.totalLe) }),
          ...(last.length ? [ctx.t("balanceLast"), ...last] : [ctx.t("noPayments")]),
        ].join("\n"),
      };
    },
  },
  MONEY_SALES: {
    pin: true,
    view: async (ctx) => {
      const sales = await ctx.call("sales", {});
      return {
        text: sales.length
          ? sales
              .map(
                (x) =>
                  `${ctx.day(x.date)} ${x.qty} ${x.crop} ${ctx.le(x.netLe)}${x.paid ? "" : ` (${ctx.t("notPaid")})`}`,
              )
              .join("\n")
          : ctx.t("noSales"),
      };
    },
  },
  MONEY_SMS: {
    pin: true,
    view: async (ctx) => {
      await ctx.call("statementSms", {});
      return { text: ctx.t("smsSent"), end: true };
    },
  },

  // 2 Savings
  SAVINGS: menu(
    (c) => c.t("mSavings"),
    [
      ["savBalance", "SAV_BALANCE"],
      ["savPct", "SAV_PCT"],
      ["savGroups", "SAV_GROUPS"],
      ["savEarly", "SAV_EARLY"],
    ],
  ),
  SAV_BALANCE: {
    pin: true,
    view: async (ctx) => {
      const { accounts } = await ctx.call("savings", {});
      return {
        text: accounts.length
          ? accounts
              .map((a) => {
                const line = ctx.t("savLine", {
                  name: a.name,
                  amount: ctx.le(a.balanceLe),
                  pct: a.pct,
                });
                return a.unlocks
                  ? `${line}, ${ctx.t("savUnlocks", { date: ctx.day(a.unlocks) })}`
                  : line;
              })
              .join("\n")
          : ctx.t("noSavings"),
      };
    },
  },
  SAV_GROUPS: {
    pin: true,
    view: async (ctx) => {
      const { groups } = await ctx.call("savings", {});
      return {
        text: groups.length
          ? groups.map((g) => `${g.name}: ${ctx.le(g.totalLe)}`).join("\n")
          : ctx.t("noGroups"),
      };
    },
  },
  SAV_PCT: {
    pin: true,
    view: async (ctx) => {
      const { accounts } = await ctx.call("savings", {});
      return accounts.length
        ? {
            text: ctx.t("pickAccount"),
            options: accounts.map((a) => pick(`${a.name} ${a.pct}%`, "SAV_PCT_ASK", { acc: a })),
          }
        : { text: ctx.t("noSavings") };
    },
  },
  SAV_PCT_ASK: {
    view: (ctx) => {
      const a = ctx.get<Account>("acc");
      return { text: ctx.t("pctAsk", { name: a.name, pct: a.pct, min: a.minPct, max: a.maxPct }) };
    },
    input: (ctx, v) => {
      const a = ctx.get<Account>("acc");
      const pct = Number(v.replace("%", ""));
      if (!Number.isInteger(pct) || pct < a.minPct || pct > a.maxPct)
        return { again: ctx.t("badNumber") };
      ctx.set({ pct });
      return { go: "SAV_PCT_PIN" };
    },
  },
  SAV_PCT_PIN: confirmWithPin(
    (ctx) => ctx.t("pctPin", { pct: ctx.get("pct") }),
    async (ctx, pin) => {
      const pct = ctx.get<number>("pct");
      await ctx.call("savePct", { accountId: ctx.get<Account>("acc").id, pct, pin });
      return ctx.t("pctDone", { pct });
    },
  ),
  SAV_EARLY: {
    pin: true,
    view: async (ctx) => {
      const { accounts } = await ctx.call("savings", {});
      const can = accounts.filter((a) => a.early && Number(a.availableLe) > 0);
      return can.length
        ? {
            text: ctx.t("pickAccount"),
            options: can.map((a) =>
              pick(`${a.name} ${ctx.le(a.availableLe)}`, "SAV_EARLY_ASK", { acc: a }),
            ),
          }
        : { text: ctx.t(accounts.length ? "earlyNone" : "noSavings") };
    },
  },
  SAV_EARLY_ASK: {
    view: (ctx) => ({
      text: ctx.t("earlyAsk", { max: ctx.le(ctx.get<Account>("acc").availableLe) }),
    }),
    input: async (ctx, v) => {
      const amountLe = amount(v);
      if (!amountLe) return { again: ctx.t("badAmount") };
      const quote = await ctx.call("earlyPreview", {
        accountId: ctx.get<Account>("acc").id,
        amountLe,
      });
      ctx.set({ amountLe, ...quote });
      return { go: "SAV_EARLY_PIN" };
    },
  },
  SAV_EARLY_PIN: confirmWithPin(
    (ctx) =>
      ctx.t("earlyPin", {
        amount: ctx.le(ctx.get("amountLe")),
        fee: ctx.le(ctx.get("feeLe")),
        net: ctx.le(ctx.get("netLe")),
      }),
    async (ctx, pin) => {
      await ctx.call("earlyWithdraw", {
        accountId: ctx.get<Account>("acc").id,
        amountLe: ctx.get("amountLe"),
        pin,
      });
      return ctx.t("earlyDone", { net: ctx.le(ctx.get("netLe")) });
    },
  ),

  // 3 Loans
  LOANS: menu(
    (c) => c.t("mLoans"),
    [
      ["loOffers", "LOAN_OFFERS"],
      ["loMine", "LOAN_MINE"],
      ["loRepay", "LOAN_REPAY"],
      ["loVoucher", "LOAN_VOUCHER"],
      ["loInsurance", "INSURANCE"],
    ],
  ),
  LOAN_OFFERS: {
    pin: true,
    view: async (ctx) => {
      const { offers } = await ctx.call("loans", {});
      return offers.length
        ? {
            text: ctx.t("pickOffer"),
            options: offers.map((o) =>
              pick(`${ctx.le(o.amountLe)} ${o.lender}`, "LOAN_OFFER", { offer: o }),
            ),
          }
        : { text: ctx.t("noOffers") };
    },
  },
  LOAN_OFFER: {
    view: (ctx) => {
      const o = ctx.get<ActionOutput<"loans">["offers"][number]>("offer");
      return {
        // Several pages: "Accept" comes after the last line of the terms.
        text: o.terms.join("\n"),
        options: [{ label: ctx.t("accept"), go: "LOAN_OFFER_PIN" }],
      };
    },
  },
  LOAN_OFFER_PIN: confirmWithPin(
    (ctx) => {
      const o = ctx.get<ActionOutput<"loans">["offers"][number]>("offer");
      return ctx.t("offerPin", { amount: ctx.le(o.amountLe), total: ctx.le(o.totalLe) });
    },
    async (ctx, pin) => {
      const o = ctx.get<ActionOutput<"loans">["offers"][number]>("offer");
      await ctx.call("acceptLoan", { loanId: o.id, pin });
      return ctx.t("offerDone", { ref: o.ref, lender: o.lender });
    },
  ),
  LOAN_MINE: {
    pin: true,
    view: async (ctx) => {
      const { open, waiting } = await ctx.call("loans", {});
      const lines = [
        ...open.map((l) =>
          ctx.t("loanLine", {
            ref: l.ref,
            lender: l.lender,
            left: ctx.le(l.leftLe),
            due: ctx.day(l.due),
          }),
        ),
        ...waiting.map((l) => ctx.t("loanWaiting", l)),
      ];
      return { text: lines.length ? lines.join("\n") : ctx.t("noLoan") };
    },
  },
  LOAN_REPAY: {
    pin: true,
    view: async (ctx) => {
      const { open } = await ctx.call("loans", {});
      return open.length
        ? {
            text: ctx.t("loRepay"),
            options: open.map((l) =>
              pick(`${l.ref} ${ctx.le(l.leftLe)}`, "LOAN_REPAY_ASK", { loan: l }),
            ),
          }
        : { text: ctx.t("noLoan") };
    },
  },
  LOAN_REPAY_ASK: {
    view: (ctx) => {
      const l = ctx.get<{ ref: string; leftLe: string }>("loan");
      return { text: ctx.t("repayAsk", { ref: l.ref, left: ctx.le(l.leftLe) }) };
    },
    input: async (ctx, v) => {
      const amountLe = amount(v);
      const l = ctx.get<{ id: string; leftLe: string }>("loan");
      if (!amountLe || Number(amountLe) > Number(l.leftLe)) return { again: ctx.t("badAmount") };
      await ctx.call("repayLoan", { loanId: l.id, amountLe });
      return { end: ctx.t("repayDone", { amount: ctx.le(amountLe) }) };
    },
  },
  LOAN_VOUCHER: {
    pin: true,
    view: async (ctx) => {
      const { voucher: v } = await ctx.call("loans", {});
      return v
        ? {
            text: ctx.t("voucher", {
              code: v.code,
              left: ctx.le(v.leftLe),
              date: ctx.day(v.expires),
            }),
            options: [{ label: ctx.t("voucherSms"), go: "LOAN_VOUCHER_SMS" }],
          }
        : { text: ctx.t("noVoucher") };
    },
  },
  LOAN_VOUCHER_SMS: {
    pin: true,
    view: async (ctx) => {
      await ctx.call("voucherSms", {});
      return { text: ctx.t("smsSent"), end: true };
    },
  },

  // Insurance (module 12): the full terms first, then the PIN
  INSURANCE: menu(
    (c) => c.t("loInsurance"),
    [
      ["inMine", "COVER_MINE"],
      ["inBuy", "COVER_OFFERS"],
    ],
  ),
  COVER_MINE: {
    pin: true,
    view: async (ctx) => {
      const { covers } = await ctx.call("insurance", {});
      const lines = covers.flatMap((c) => [
        ctx.t("coverLine", {
          name: c.name,
          status: ctx.bi(c.status),
          max: ctx.le(c.maxLe),
          from: ctx.day(c.from),
          to: ctx.day(c.to),
        }),
        ...(c.owed
          ? [ctx.t("coverOwed", { left: ctx.le(c.owed.leftLe), date: ctx.day(c.owed.before) })]
          : []),
      ]);
      return { text: lines.length ? lines.join("\n") : ctx.t("noInsurance") };
    },
  },
  COVER_OFFERS: {
    pin: true,
    view: async (ctx) => {
      const { offers } = await ctx.call("insurance", {});
      return offers.length
        ? {
            text: ctx.t("pickCover"),
            options: offers.map((o) =>
              pick(`${o.name} ${ctx.le(o.premiumLe)}`, "COVER_OFFER", { cover: o }),
            ),
          }
        : { text: ctx.t("noCoverOffers") };
    },
  },
  COVER_OFFER: {
    view: (ctx) => ({
      text: ctx.get<Cover>("cover").terms.join("\n"),
      options: [{ label: ctx.t("accept"), go: "COVER_PIN" }],
    }),
  },
  COVER_PIN: confirmWithPin(
    (ctx) => {
      const c = ctx.get<Cover>("cover");
      return ctx.t("coverPin", { name: c.name, premium: ctx.le(c.premiumLe) });
    },
    async (ctx, pin) => {
      await ctx.call("buyInsurance", { productId: ctx.get<Cover>("cover").id, pin });
      return ctx.t("coverDone");
    },
  ),

  // 4 My Farm
  FARM: menu(
    (c) => c.t("mFarm"),
    [
      ["faExpense", "EXPENSE"],
      ["faHarvest", "HARVEST"],
      ["faSeason", "SEASON"],
    ],
  ),
  EXPENSE: {
    view: (ctx) => ({
      text: ctx.t("expType"),
      options: (["INPUT_PURCHASE", "LABOUR", "LAND_PREP", "TRANSPORT", "OTHER_COST"] as const).map(
        (type) => pick(ctx.t(`exp${type}`), "EXPENSE_AMOUNT", { type }),
      ),
    }),
  },
  EXPENSE_AMOUNT: {
    view: (ctx) => ({ text: ctx.t("expAmount", { type: expense(ctx) }) }),
    input: async (ctx, v) => {
      const amountLe = amount(v);
      if (!amountLe) return { again: ctx.t("badAmount") };
      await ctx.call("addExpense", { type: ctx.get("type"), amountLe });
      return { end: ctx.t("expDone", { type: expense(ctx), amount: ctx.le(amountLe) }) };
    },
  },
  HARVEST: {
    view: async (ctx) => ({
      text: ctx.t("harCrop"),
      options: (await ctx.call("crops", {})).map((c) => pick(c.name, "HARVEST_KG", { crop: c })),
    }),
  },
  HARVEST_KG: {
    view: (ctx) => ({ text: ctx.t("harKg", { crop: ctx.get<{ name: string }>("crop").name }) }),
    input: async (ctx, v) => {
      const kg = amount(v.replace(/kg$/i, ""));
      const crop = ctx.get<{ id: string; name: string }>("crop");
      if (!kg) return { again: ctx.t("badNumber") };
      await ctx.call("addHarvest", { cropId: crop.id, kg });
      return { end: ctx.t("harDone", { kg: String(Number(kg)), crop: crop.name }) };
    },
  },
  SEASON: {
    pin: true,
    view: async (ctx) => {
      const x = await ctx.call("season", {});
      return {
        text: ctx.t("season", {
          season: x.season,
          spent: ctx.le(x.spentLe),
          sold: ctx.le(x.soldLe),
          net: ctx.le(x.netLe),
          kg: x.kg,
        }),
      };
    },
  },

  // 5 Score and consent
  SCORE: {
    pin: true,
    view: async (ctx) => {
      const [x, c] = await Promise.all([ctx.call("score", {}), ctx.call("consents", {})]);
      return {
        text: x
          ? [
              ctx.t("score", { score: x.score, band: ctx.bi(x.band) }),
              ...(x.tip ? [ctx.t("scoreTip", { tip: ctx.bi(x.tip) })] : []),
            ].join("\n")
          : ctx.t("noScore"),
        options: [
          { label: ctx.t("scRequests", { n: c.pending.length }), go: "REQUESTS" },
          { label: ctx.t("scViewers"), go: "VIEWERS" },
        ],
      };
    },
  },
  REQUESTS: {
    pin: true,
    view: async (ctx) => {
      const { pending } = await ctx.call("consents", {});
      return pending.length
        ? {
            text: ctx.t("pickRequest"),
            options: pending.map((r) => pick(r.org, "REQUEST", { request: r })),
          }
        : { text: ctx.t("noRequests") };
    },
  },
  REQUEST: {
    view: (ctx) => {
      const r = request(ctx);
      return {
        text: ctx.t("request", {
          org: r.org,
          scope: ctx.bi(r.scope),
          months: r.months,
          purpose: r.purpose,
        }),
        options: [
          pick(ctx.t("allow"), "REQUEST_PIN", { grant: true }),
          pick(ctx.t("decline"), "REQUEST_PIN", { grant: false }),
        ],
      };
    },
  },
  REQUEST_PIN: confirmWithPin(
    (ctx) => {
      const { org, months } = request(ctx);
      return ctx.t(ctx.get<boolean>("grant") ? "allowPin" : "declinePin", { org, months });
    },
    async (ctx, pin) => {
      const grant = ctx.get<boolean>("grant");
      await ctx.call("respondConsent", { id: request(ctx).id, grant, pin });
      return ctx.t(grant ? "allowDone" : "declineDone", { org: request(ctx).org });
    },
  ),
  VIEWERS: {
    pin: true,
    view: async (ctx) => {
      const { viewers } = await ctx.call("consents", {});
      return {
        text: viewers.length
          ? [ctx.t("viewers"), ...viewers.map((v) => `${ctx.day(v.date)} ${v.org}`)].join("\n")
          : ctx.t("noViewers"),
      };
    },
  },

  // 6 Profile
  PROFILE: {
    pin: true,
    view: (ctx) => ({
      text: ctx.t("profile", {
        name: ctx.me.name,
        id: ctx.me.agrilinkId ?? "-",
        coop: ctx.me.coop ?? ctx.t("none"),
        wallet: ctx.me.wallet ?? ctx.t("none"),
      }),
      options: [
        { label: ctx.t("prPin"), go: "PROFILE_PIN" },
        { label: ctx.t("prLang"), go: "LANG_CHANGE" },
      ],
    }),
  },
  HELP: {
    view: async (ctx) => {
      const h = await ctx.call("help", {});
      return {
        text:
          h.coop && h.phone ? ctx.t("help", { coop: h.coop, phone: h.phone }) : ctx.t("helpNone"),
      };
    },
  },
};

const expense = (ctx: Ctx) => ctx.t(`exp${ctx.get("type")}` as TextKey);
const request = (ctx: Ctx) => ctx.get<ActionOutput<"consents">["pending"][number]>("request");

/** Registration, used by the person themself and by an agent for a farmer (forOther). */
const REGISTER: Record<string, State> = {
  REG: {
    view: (ctx) => ({
      text: ctx.t(ctx.s.role === "AGENT" ? "regConsentAgent" : "regConsent"),
      options: [
        pick(ctx.t("yes"), ctx.s.role === "AGENT" ? "REG_PHONE" : "REG_NAME", {
          clientRef: crypto.randomUUID(),
        }),
        { label: ctx.t("no"), go: "END_DECLINED" },
      ],
    }),
  },
  END_DECLINED: { view: (ctx) => ({ text: ctx.t("regDeclined"), end: true }) },
  REG_PHONE: {
    view: (ctx) => ({ text: ctx.t("regPhone") }),
    input: (ctx, v) => {
      const regPhone = normalizeSlPhone(v);
      if (!regPhone) return { again: ctx.t("badPhone") };
      ctx.set({ regPhone });
      return { go: "REG_NAME" };
    },
  },
  REG_NAME: textInput("regName", "fullName", 3, "REG_GENDER"),
  REG_GENDER: {
    view: (ctx) => ({
      text: ctx.t("regGender"),
      options: [
        pick(ctx.t("woman"), "REG_DISTRICT", { gender: "FEMALE" }),
        pick(ctx.t("man"), "REG_DISTRICT", { gender: "MALE" }),
      ],
    }),
  },
  REG_DISTRICT: {
    view: async (ctx) => ({
      text: ctx.t("regDistrict"),
      options: (await ctx.call("districts", {})).map((d) =>
        pick(d.name, "REG_CHIEFDOM", { districtId: d.id }),
      ),
    }),
  },
  REG_CHIEFDOM: {
    view: async (ctx) => ({
      text: ctx.t("regChiefdom"),
      options: (await ctx.call("chiefdoms", { districtId: ctx.get("districtId") })).map((c) =>
        pick(c.name, "REG_COMMUNITY", { chiefdomId: c.id }),
      ),
    }),
  },
  REG_COMMUNITY: textInput("regCommunity", "community", 2, "REG_CROP"),
  REG_CROP: {
    view: async (ctx) => ({
      text: ctx.t("regCrop"),
      options: (await ctx.call("crops", {})).map((c) =>
        pick(c.name, "REG_ACRES", { cropId: c.id }),
      ),
    }),
  },
  REG_ACRES: {
    view: (ctx) => ({ text: ctx.t("regAcres") }),
    input: async (ctx, v) => {
      const sizeAcres = amount(v);
      if (!sizeAcres || Number(sizeAcres) > 1000) return { again: ctx.t("badNumber") };
      const agent = ctx.s.role === "AGENT";
      const { agrilinkId } = await ctx.call("register", {
        clientRef: ctx.get("clientRef"),
        phone: agent ? ctx.get("regPhone") : null,
        fullName: ctx.get("fullName"),
        gender: ctx.get("gender"),
        districtId: ctx.get("districtId"),
        chiefdomId: ctx.get("chiefdomId"),
        community: ctx.get("community"),
        cropId: ctx.get("cropId"),
        sizeAcres: String(Number(sizeAcres)),
      });
      return {
        end: ctx.t(agent ? "regDoneAgent" : "regDone", {
          id: agrilinkId,
          name: ctx.get<string>("fullName").slice(0, 60),
        }),
      };
    },
  },
};

function textInput(label: TextKey, field: string, min: number, go: string): State {
  return {
    view: (ctx) => ({ text: ctx.t(label) }),
    input: (ctx, v) => {
      const value = v.replace(/\s+/g, " ").trim().slice(0, 100);
      if (value.length < min || !/\p{L}/u.test(value)) return { again: ctx.t("tooShort") };
      ctx.set({ [field]: value });
      return { go };
    },
  };
}

const DEALER: Record<string, State> = {
  HOME_AGRO_DEALER: menu(
    (c) => c.t("home", { name: c.me.name.slice(0, 30) }),
    [
      ["deRedeem", "VOUCHER"],
      ["deToday", "DEALER_TODAY"],
      ["deSettle", "DEALER_SETTLE"],
      ["prPin", "PROFILE_PIN"],
      ["prLang", "LANG_CHANGE"],
    ],
  ),
  VOUCHER: {
    view: (ctx) => ({ text: ctx.t("deCode") }),
    input: async (ctx, v) => {
      const code = v.toUpperCase();
      const found = await ctx.call("voucherLookup", { code });
      ctx.set({ code, farmer: found.farmer, leftLe: found.leftLe });
      return { go: "VOUCHER_ITEM" };
    },
  },
  VOUCHER_ITEM: {
    view: async (ctx) => {
      const items = await ctx.call("dealerItems", { code: ctx.get("code") });
      return items.length
        ? {
            text: ctx.t("deItems", { farmer: ctx.get("farmer"), left: ctx.le(ctx.get("leftLe")) }),
            options: items.map((i) =>
              pick(`${i.name.slice(0, 34)} ${ctx.le(i.priceLe)}`, "VOUCHER_QTY", { item: i }),
            ),
          }
        : { text: ctx.t("deNoItems") };
    },
  },
  VOUCHER_QTY: {
    view: (ctx) => {
      const i = ctx.get<{ name: string; priceLe: string }>("item");
      return { text: ctx.t("deQty", { item: i.name.slice(0, 60), price: ctx.le(i.priceLe) }) };
    },
    input: async (ctx, v) => {
      const qty = Number(v);
      if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return { again: ctx.t("badNumber") };
      const { amountLe } = await ctx.call("redeemOtp", {
        code: ctx.get("code"),
        itemId: ctx.get<{ id: string }>("item").id,
        qty,
      });
      ctx.set({ qty, amountLe, clientRef: crypto.randomUUID() });
      return { go: "VOUCHER_OTP" };
    },
  },
  VOUCHER_OTP: {
    secret: true,
    view: (ctx) => ({ text: ctx.t("deOtp", { amount: ctx.le(ctx.get("amountLe")) }) }),
    input: async (ctx, otp) => {
      if (!/^\d{6}$/.test(otp)) return { again: ctx.t("badNumber") };
      const r = await ctx.call("redeem", {
        code: ctx.get("code"),
        itemId: ctx.get<{ id: string }>("item").id,
        qty: ctx.get("qty"),
        otp,
        clientRef: ctx.get("clientRef"),
      });
      return { end: ctx.t("deDone", { amount: ctx.le(r.amountLe), ref: r.ref }) };
    },
  },
  DEALER_TODAY: {
    pin: true,
    view: async (ctx) => {
      const { today } = await ctx.call("redemptions", {});
      return { text: ctx.t("deTodayText", { n: today.count, amount: ctx.le(today.amountLe) }) };
    },
  },
  DEALER_SETTLE: {
    pin: true,
    view: async (ctx) => {
      const r = await ctx.call("redemptions", {});
      return {
        text: ctx.t("deSettleText", { paid: ctx.le(r.settledLe), pending: ctx.le(r.pendingLe) }),
      };
    },
  },
};

const AGENT: Record<string, State> = {
  HOME_AGENT: menu(
    (c) => c.t("home", { name: c.me.name.slice(0, 30) }),
    [
      ["agRegister", "REG"],
      ["agStatus", "AGENT_STATUS"],
      ["agStats", "AGENT_STATS"],
      ["prPin", "PROFILE_PIN"],
      ["prLang", "LANG_CHANGE"],
    ],
  ),
  AGENT_STATUS: {
    pin: true,
    view: (ctx) => ({ text: ctx.t("agAsk") }),
    input: async (ctx, q) => {
      const f = await ctx.call("farmerStatus", { q });
      return {
        end: ctx.t("agResult", {
          name: f.name.slice(0, 50),
          id: f.id,
          status: f.status,
          wallet: ctx.t(f.wallet ? "yes" : "no"),
        }),
      };
    },
  },
  AGENT_STATS: {
    pin: true,
    view: async (ctx) => ({ text: ctx.t("agStatsText", await ctx.call("agentStats", {})) }),
  },
};

/** Asks for the PIN, then goes on. A right PIN counts for 3 minutes. */
const askPin = (label: TextKey, go: string): State => ({
  secret: true,
  view: (ctx) => ({ text: ctx.t(label) }),
  input: async (ctx, pin) => {
    if (!isPin(pin)) return { again: ctx.t("pinFormat") };
    const r = await ctx.call("verifyPin", { pin });
    if (r.locked) return { end: ctx.t("pinLocked") };
    if (!r.ok) return { again: ctx.t("pinWrong", { n: r.remaining }) };
    ctx.s.pinOkUntil = ctx.now() + PIN_OK_MS;
    return { go };
  },
});

/** Choose a new PIN; the next screen asks for it again. */
const newPin = (repeat: string): State => ({
  secret: true,
  view: (ctx) => ({ text: ctx.t("pinNew") }),
  input: (ctx, pin) => {
    // 1111, 1234, 4321… are the first ones a thief tries.
    const easy = /^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin);
    if (!isPin(pin) || easy) return { again: ctx.t("pinRule") };
    ctx.set({ newPin: ctx.seal(pin) });
    return { go: repeat };
  },
});

const repeatPin = (done: (ctx: Ctx) => Outcome): State => ({
  secret: true,
  view: (ctx) => ({ text: ctx.t("pinRepeat") }),
  input: async (ctx, pin) => {
    const same = ctx.seal(pin) === ctx.get("newPin");
    delete ctx.s.data.newPin;
    if (!same) {
      ctx.s.stack.pop();
      return { again: ctx.t("pinDiffers") };
    }
    await ctx.call("setPin", { pin });
    ctx.me.pinSet = true;
    ctx.s.pinOkUntil = ctx.now() + PIN_OK_MS;
    return done(ctx);
  },
});

const START: Record<string, State> = {
  END_BLOCKED: { view: (ctx) => ({ text: ctx.t("blocked"), end: true }) },
  END_USE_APP: { view: (ctx) => ({ text: ctx.t("useApp"), end: true }) },
  RESUME: {
    view: (ctx) => ({
      text: ctx.t("resume"),
      options: [
        { label: ctx.t("yes"), go: "@DRAFT" },
        { label: ctx.t("no"), go: "@FIRST" },
      ],
    }),
  },
  ROLE: {
    view: (ctx) => ({
      text: ctx.t("asWho", { name: ctx.me.name.split(" ")[0]!.slice(0, 20) }),
      options: ctx.me.roles.map((role) => ({
        label: ctx.t(`role${role}`),
        go: `ROLE_${role}`,
      })),
    }),
  },
  LANG_GUEST: language(true, "LANG_GUEST_SET"),
  LANG_GUEST_SET: {
    view: (ctx) => {
      ctx.s.locale = ctx.get<Locale>("locale");
      ctx.s.stack = ["GUEST"];
      return START.GUEST!.view(ctx);
    },
  },
  GUEST: menu(
    (c) => c.t("guest"),
    [
      ["guRegister", "REG"],
      ["guAgent", "AGENTS"],
    ],
  ),
  AGENTS: {
    view: async (ctx) => ({
      text: ctx.t("regDistrict"),
      options: (await ctx.call("districts", {})).map((d) =>
        pick(d.name, "AGENTS_LIST", { districtId: d.id }),
      ),
    }),
  },
  AGENTS_LIST: {
    view: async (ctx) => {
      const agents = await ctx.call("agents", { districtId: ctx.get("districtId") });
      return {
        text: agents.length
          ? [ctx.t("agents"), ...agents.map((a) => `${a.name} ${a.phone}`)].join("\n")
          : ctx.t("noAgents"),
      };
    },
  },

  // First dial of a registered person: language → PIN → menu
  LANG_FIRST: language(true, "NEWPIN"),
  NEWPIN: {
    ...newPin("NEWPIN_REPEAT"),
    view: async (ctx) => {
      const locale = ctx.get<Locale | undefined>("locale");
      if (locale && locale !== ctx.me.locale) {
        await ctx.call("setLocale", { locale });
        ctx.me.locale = locale;
      }
      if (locale) ctx.s.locale = locale;
      return { text: ctx.t("pinNew") };
    },
  },
  NEWPIN_REPEAT: repeatPin(() => ({ go: "@FIRST" })),

  PIN: askPin("pinEnter", "@PIN_OK"),
  PROFILE_PIN: askPin("pinCurrent", "PROFILE_PIN_NEW"),
  PROFILE_PIN_NEW: newPin("PROFILE_PIN_REPEAT"),
  PROFILE_PIN_REPEAT: repeatPin((ctx) => ({ end: ctx.t("pinSaved") })),
  LANG_CHANGE: language(false, "LANG_SAVE"),
  LANG_SAVE: {
    view: async (ctx) => {
      const locale = ctx.get<Locale>("locale");
      await ctx.call("setLocale", { locale });
      ctx.s.locale = locale;
      return { text: ctx.t("langSaved"), end: true };
    },
  },
};

for (const role of ["FARMER", "AGRO_DEALER", "AGENT"] as const)
  START[`ROLE_${role}`] = {
    view: (ctx) => {
      ctx.s.role = role;
      ctx.s.stack = [`HOME_${role}`];
      return STATES[`HOME_${role}`]!.view(ctx);
    },
  };

export const STATES: Record<string, State> = {
  ...START,
  ...FARMER,
  ...REGISTER,
  ...DEALER,
  ...AGENT,
};
