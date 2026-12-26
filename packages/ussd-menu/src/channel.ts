/**
 * What the USSD menus need from SaloneFarm (module 09). The menus hold no business rules: every value
 * and every action comes from here. apps/ussd calls it over HTTP, the browser simulator directly.
 * Money is a string in Leones, dates are ISO strings.
 */
export type UssdRole = "FARMER" | "AGRO_DEALER" | "AGENT";
export type Locale = "en" | "kri";

export interface Me {
  registered: boolean;
  /** Suspended accounts get no menu */
  blocked: boolean;
  name: string;
  locale: Locale;
  pinSet: boolean;
  roles: UssdRole[];
  agrilinkId: string | null;
  coop: string | null;
  wallet: string | null;
}

type Pin = { pin: string };
type Item = { id: string; name: string };
type Bi = { en: string; kri: string };

/** action → [input, output] */
export interface ChannelActions {
  me: [object, Me];
  setLocale: [{ locale: Locale }, null];
  /** Changing an existing PIN is refused unless verifyPin succeeded just before */
  setPin: [Pin, null];
  verifyPin: [Pin, { ok: boolean; locked: boolean; remaining: number }];
  // Farmer
  balance: [object, { totalLe: string; payments: { date: string; amountLe: string }[] }];
  sales: [object, { date: string; crop: string; qty: string; netLe: string; paid: boolean }[]];
  statementSms: [object, null];
  savings: [
    object,
    {
      accounts: {
        id: string;
        name: string;
        balanceLe: string;
        availableLe: string;
        pct: number;
        minPct: number;
        maxPct: number;
        unlocks: string | null;
        early: boolean;
      }[];
      groups: { name: string; totalLe: string }[];
    },
  ];
  savePct: [{ accountId: string; pct: number } & Pin, null];
  earlyPreview: [{ accountId: string; amountLe: string }, { feeLe: string; netLe: string }];
  earlyWithdraw: [{ accountId: string; amountLe: string } & Pin, null];
  loans: [
    object,
    {
      offers: {
        id: string;
        ref: string;
        lender: string;
        amountLe: string;
        totalLe: string;
        /** The full loan terms, the same as in the app */
        terms: string[];
      }[];
      open: { id: string; ref: string; lender: string; leftLe: string; due: string | null }[];
      waiting: { ref: string; lender: string }[];
      voucher: { code: string; leftLe: string; expires: string } | null;
    },
  ];
  acceptLoan: [{ loanId: string } & Pin, null];
  repayLoan: [{ loanId: string; amountLe: string }, null];
  voucherSms: [object, null];
  insurance: [
    object,
    {
      covers: {
        name: string;
        status: Bi;
        maxLe: string;
        from: string;
        to: string;
        /** Premium still to pay, and before which day; null when nothing is owed */
        owed: { leftLe: string; before: string } | null;
      }[];
      offers: { id: string; name: string; premiumLe: string; terms: string[] }[];
    },
  ];
  buyInsurance: [{ productId: string } & Pin, null];
  score: [object, { score: number; band: Bi; tip: Bi | null } | null];
  consents: [
    object,
    {
      pending: { id: string; org: string; scope: Bi; purpose: string; months: number }[];
      viewers: { org: string; date: string }[];
    },
  ];
  respondConsent: [{ id: string; grant: boolean } & Pin, null];
  addExpense: [{ type: string; amountLe: string }, null];
  crops: [object, Item[]];
  addHarvest: [{ cropId: string; kg: string }, null];
  season: [object, { season: string; spentLe: string; soldLe: string; netLe: string; kg: string }];
  help: [object, { coop: string | null; phone: string | null }];
  // Not registered, and the agent's quick registration
  districts: [object, Item[]];
  chiefdoms: [{ districtId: string }, Item[]];
  agents: [{ districtId: string }, { name: string; phone: string }[]];
  register: [
    {
      clientRef: string;
      phone: string | null;
      fullName: string;
      gender: "FEMALE" | "MALE";
      districtId: string;
      chiefdomId: string;
      community: string;
      cropId: string;
      sizeAcres: string;
    },
    { agrilinkId: string },
  ];
  // Agro-dealer
  voucherLookup: [{ code: string }, { farmer: string; leftLe: string }];
  dealerItems: [{ code: string }, { id: string; name: string; priceLe: string }[]];
  redeemOtp: [{ code: string; itemId: string; qty: number }, { amountLe: string }];
  redeem: [
    { code: string; itemId: string; qty: number; otp: string; clientRef: string },
    { ref: string; amountLe: string },
  ];
  redemptions: [
    object,
    { today: { count: number; amountLe: string }; settledLe: string; pendingLe: string },
  ];
  // Agent
  farmerStatus: [{ q: string }, { name: string; id: string; status: string; wallet: boolean }];
  agentStats: [object, { month: number; total: number }];
}

export type ActionName = keyof ChannelActions;
export type ActionInput<A extends ActionName> = ChannelActions[A][0];
export type ActionOutput<A extends ActionName> = ChannelActions[A][1];

export interface ChannelContext {
  phone: string;
  /** Which of the person's roles is using the menu */
  role: UssdRole | null;
  locale: Locale;
}

export interface ChannelApi {
  call<A extends ActionName>(
    action: A,
    ctx: ChannelContext,
    input: ActionInput<A>,
  ): Promise<ActionOutput<A>>;
}

/** A refusal with a message for the person (already in their language). */
export class ChannelError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "ChannelError";
  }
}
