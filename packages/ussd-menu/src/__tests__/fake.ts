import type { ActionName, ActionOutput, ChannelApi, Me } from "../channel";
import type { ChannelError } from "../channel";
import { handleUssd } from "../engine";
import type { SessionStore } from "../session";

const LONG = "Koinadugu Women Farmers Multi-purpose Cooperative Society";
const later = "2027-01-31T00:00:00.000Z";

export const ME: Me = {
  registered: true,
  blocked: false,
  name: "Aminata Sesay",
  locale: "en",
  pinSet: true,
  roles: ["FARMER"],
  agrilinkId: "AP-BOM-000123",
  coop: LONG,
  wallet: "077 100 001",
};
const bi = (s: string) => ({ en: s, kri: s });

/** Long names and big amounts, so the screens are tested at their fullest. */
export const DATA: { [A in ActionName]: ActionOutput<A> } = {
  me: ME,
  setLocale: null,
  setPin: null,
  verifyPin: { ok: true, locked: false, remaining: 0 },
  balance: {
    totalLe: "1248250.50",
    payments: Array.from({ length: 3 }, () => ({ date: later, amountLe: "113740.25" })),
  },
  sales: Array.from({ length: 3 }, () => ({
    date: later,
    crop: "Rice",
    qty: "1250 kg",
    netLe: "113740.25",
    paid: false,
  })),
  statementSms: null,
  savings: {
    accounts: ["Harvest Lock", "School fees savings"].map((name, i) => ({
      id: `a${i}`,
      name,
      balanceLe: "114850.00",
      availableLe: "114850.00",
      pct: 10,
      minPct: 5,
      maxPct: 30,
      unlocks: later,
      early: true,
    })),
    groups: [{ name: LONG, totalLe: "2100.00" }],
  },
  savePct: null,
  earlyPreview: { feeLe: "25.00", netLe: "475.00" },
  earlyWithdraw: null,
  loans: {
    offers: [
      {
        id: "l1",
        ref: "LN-000123",
        lender: LONG,
        amountLe: "3500.00",
        totalLe: "3850.00",
        terms: [
          `${LONG}: Rice fertiliser loan`,
          "You receive an input voucher worth Le 3,500 (valid 60 days).",
          "Fee: Le 350. Total to repay: Le 3,850.",
          "Repayment: up to 50% of each sale paid through SaloneFarm until repaid. You always keep at least 30%.",
          "You can cancel within 24 hours if you have not used the voucher.",
        ],
      },
    ],
    open: [{ id: "l2", ref: "LN-000100", lender: LONG, leftLe: "2850.00", due: later }],
    waiting: [{ ref: "LN-000101", lender: LONG }],
    voucher: { code: "ABCD-EFGH", leftLe: "3500.00", expires: later },
  },
  acceptLoan: null,
  repayLoan: null,
  voucherSms: null,
  insurance: {
    covers: [
      {
        name: "Rice Rain Cover main season",
        status: bi("Waiting for payment"),
        maxLe: "114850.00",
        from: later,
        to: later,
        owed: { leftLe: "9188.00", before: later },
      },
    ],
    offers: [
      {
        id: "ins1",
        name: "Rice Rain Cover main season",
        premiumLe: "9188.00",
        terms: [
          `${LONG}: Rice Rain Cover main season`,
          "Premium: Le 9,188. The most it can pay you: Le 114,850.",
          "It pays by the rain measured in a month for your whole district: under 100 mm = Le 34,455; under 50 mm = Le 114,850.",
          "Nobody inspects your farm. If your farm does badly but the district number is fine, it does not pay.",
        ],
      },
    ],
  },
  buyInsurance: null,
  score: {
    score: 72,
    band: bi("Good"),
    tip: bi("Save something every month (or contribute on time in your group) to add points."),
  },
  consents: {
    pending: Array.from({ length: 8 }, (_, i) => ({
      id: `c${i}`,
      org: LONG,
      scope: bi("Passport (score, sales, savings, repayments)"),
      purpose: "check a fertiliser loan for the coming main season",
      months: 12,
    })),
    viewers: Array.from({ length: 4 }, () => ({ org: LONG, date: later })),
  },
  respondConsent: null,
  addExpense: null,
  crops: Array.from({ length: 12 }, (_, i) => ({ id: `crop${i}`, name: `Sweet potato ${i}` })),
  addHarvest: null,
  season: {
    season: "2026-MAIN",
    spentLe: "104120.00",
    soldLe: "113740.00",
    netLe: "9620.00",
    kg: "12250",
  },
  help: { coop: LONG, phone: "076 000 002" },
  districts: Array.from({ length: 16 }, (_, i) => ({ id: `d${i}`, name: `Western Area ${i}` })),
  chiefdoms: Array.from({ length: 15 }, (_, i) => ({ id: `ch${i}`, name: `Bombali Shebora ${i}` })),
  agents: Array.from({ length: 3 }, () => ({ name: LONG, phone: "076 000 005" })),
  register: { agrilinkId: "AP-BOM-000777" },
  voucherLookup: { farmer: "Aminata S.", leftLe: "3500.00" },
  dealerItems: Array.from({ length: 9 }, (_, i) => ({
    id: `i${i}`,
    name: `NPK 15-15-15 fertiliser 50 kg bag ${i}`,
    priceLe: "1450.00",
  })),
  redeemOtp: { amountLe: "2900.00" },
  redeem: { ref: "RDM-000012", amountLe: "2900.00" },
  redemptions: { today: { count: 4, amountLe: "9200.00" }, settledLe: "9200.00", pendingLe: "0" },
  farmerStatus: { name: "Aminata Sesay", id: "AP-BOM-000123", status: "Active", wallet: true },
  agentStats: { month: 12, total: 240 },
};

export function memoryStore(): SessionStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async <T>(key: string) => (data.has(key) ? (structuredClone(data.get(key)) as T) : null),
    set: async (key, value) => void data.set(key, structuredClone(value)),
    del: async (key) => void data.delete(key),
    lock: async (key) => (data.has(key) ? false : !!data.set(key, 1)),
  };
}

export type Override = Partial<{ [A in ActionName]: ActionOutput<A> | ChannelError | Error }>;

export function fakeApi(over: Override = {}) {
  const calls: { action: ActionName; input: Record<string, unknown> }[] = [];
  const api: ChannelApi = {
    async call(action, _ctx, input) {
      calls.push({ action, input: input as Record<string, unknown> });
      const v = action in over ? over[action] : DATA[action];
      if (v instanceof Error) throw v;
      return structuredClone(v) as never;
    },
  };
  return { api, calls };
}

/** A phone: press keys, get screens. */
export function phone(over: Override = {}, opts: { number?: string; store?: SessionStore } = {}) {
  const { api, calls } = fakeApi(over);
  const store = opts.store ?? memoryStore();
  const errors: unknown[] = [];
  let sessionId = "s0";
  let text = "";
  let n = 0;
  const clock = { now: 1_800_000_000_000 };
  const send = async () => {
    const r = await handleUssd(
      {
        api,
        store,
        secret: "test-secret",
        now: () => clock.now,
        onError: (e) => errors.push(e),
      },
      { sessionId, phone: opts.number ?? "+23277100001", text },
    );
    last = r;
    return r.reply;
  };
  let last: Awaited<ReturnType<typeof handleUssd>>;
  return {
    calls,
    store,
    errors,
    clock,
    over,
    dial: () => {
      sessionId = `s${++n}`;
      text = "";
      return send();
    },
    async press(...keys: string[]) {
      let screen = "";
      for (const k of keys) {
        text = text ? `${text}*${k}` : k;
        screen = await send();
      }
      return screen;
    },
    repeat: send,
    log: () => last.log,
  };
}
