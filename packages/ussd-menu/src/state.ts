import { createHmac } from "node:crypto";
import { formatLe } from "@agrilink/validation";
import type { ActionInput, ActionName, ActionOutput, ChannelApi, Me } from "./channel";
import type { Session, StateId } from "./session";
import { type TextKey, TEXTS } from "./texts";

export interface Option {
  label: string;
  go: StateId;
  /** Remember these values when chosen */
  set?: Record<string, unknown>;
  key?: string;
}

export interface View {
  text: string;
  options?: Option[];
  /** Last screen: the session ends */
  end?: boolean;
}

/** After an input: go to a state, end with a message, or show the screen again with a message. */
export type Outcome = { go: StateId } | { end: string } | { again: string };

export interface State {
  /** Personal data: the PIN is asked first (once every 3 minutes) */
  pin?: boolean;
  /** The input is a PIN or a code: never logged */
  secret?: boolean;
  view(ctx: Ctx): Promise<View> | View;
  input?(ctx: Ctx, value: string): Promise<Outcome> | Outcome;
}

export class Ctx {
  constructor(
    readonly s: Session,
    private readonly api: ChannelApi,
    private readonly secret: string,
    readonly now: () => number,
  ) {}

  /** To compare a PIN typed twice without keeping it */
  seal = (pin: string): string =>
    createHmac("sha256", this.secret).update(`${this.s.id}:${pin}`).digest("hex");

  get me(): Me {
    if (!this.s.me) throw new Error("No profile loaded");
    return this.s.me;
  }

  t = (key: TextKey, vars: Record<string, string | number> = {}): string =>
    TEXTS[key][this.s.locale].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));

  /** Text that comes in both languages */
  bi = (v: { en: string; kri: string }): string => v[this.s.locale];
  le = (v: string): string => formatLe(v);
  /** 25/12/26 */
  day = (iso: string | null): string =>
    iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : "-";

  call = <A extends ActionName>(action: A, input: ActionInput<A>): Promise<ActionOutput<A>> =>
    this.api.call(action, { phone: this.s.phone, role: this.s.role, locale: this.s.locale }, input);

  get<T = string>(key: string): T {
    return this.s.data[key] as T;
  }
  set(values: Record<string, unknown>) {
    Object.assign(this.s.data, values);
  }
}
