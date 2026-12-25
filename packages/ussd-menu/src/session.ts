import type { Locale, Me, UssdRole } from "./channel";
import type { Page } from "./compose";
import type { Option } from "./state";

export type StateId = string;

export interface Step {
  state: StateId;
  /** What the person typed; PINs and codes are "****" */
  input: string;
  at: string;
}

export interface Session {
  id: string;
  phone: string;
  startedAt: number;
  locale: Locale;
  role: UssdRole | null;
  me: Me | null;
  /** Where the person is; the last one is on the screen */
  stack: StateId[];
  /** The screen as shown: choices are read from it, so a list that changed meanwhile can't mix them up */
  pages: Page[];
  options: Option[];
  page: number;
  /** Choices made so far. A new PIN is kept only as a keyed hash until it is typed twice. */
  data: Record<string, unknown>;
  /** Reading balances is allowed until then */
  pinOkUntil: number;
  /** Length of the gateway's `text` already handled */
  seen: number;
  /** Last answer, repeated when the gateway sends the same request again */
  reply: string;
  steps: Step[];
}

/** Saved work when a session drops. */
export interface Draft {
  stack: StateId[];
  data: Record<string, unknown>;
  locale: Locale;
  role: UssdRole | null;
}

export const SESSION_TTL_SEC = 180;
export const DRAFT_TTL_SEC = 600;
export const PIN_OK_MS = 180_000;

export interface SessionStore {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSec: number): Promise<void>;
  del(key: string): Promise<void>;
  /** True when the caller got the lock (it expires by itself). */
  lock(key: string, ttlSec: number): Promise<boolean>;
}
