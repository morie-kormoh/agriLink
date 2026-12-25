import { type ChannelApi, ChannelError } from "./channel";
import { clip, compose } from "./compose";
import { STATES } from "./menus";
import {
  DRAFT_TTL_SEC,
  type Draft,
  SESSION_TTL_SEC,
  type Session,
  type SessionStore,
  type StateId,
  type Step,
} from "./session";
import { Ctx, type Outcome } from "./state";
import { TEXTS } from "./texts";

/**
 * The menu engine: takes what the gateway sent, returns "CON …" (more to come) or "END …".
 * The gateway sends everything typed so far joined with "*"; only the new part is handled.
 */
export interface HandleResult {
  reply: string;
  /** null for a repeated request */
  log: {
    sessionId: string;
    phone: string;
    steps: Step[];
    lastState: StateId;
    /** null while the session is open */
    outcome: SessionOutcome;
    durationMs: number;
  } | null;
}

interface Deps {
  api: ChannelApi;
  store: SessionStore;
  /** Key for hashing a new PIN while it is typed twice */
  secret: string;
  now?: () => number;
  onError?: (e: unknown) => void;
}

type SessionOutcome = "COMPLETED" | "ERROR" | null;

const draftKey = (phone: string) => `d:${phone}`;
/** Screens that make no sense to come back to in a new session. */
const NOT_RESUMABLE = /^(LANG|NEWPIN|ROLE|HOME|GUEST$|PROFILE_PIN|END)/;
const isMenuStart = (id: StateId) => id.startsWith("HOME_") || id === "GUEST";

export async function handleUssd(
  deps: Deps,
  req: { sessionId: string; phone: string; text: string },
): Promise<HandleResult> {
  const now = deps.now ?? Date.now;
  const key = `s:${req.phone}:${req.sessionId}`;
  /** The same request again, or anything after the last screen: repeat the answer. */
  const repeated = (s: Session | null) =>
    s?.reply && (s.seen === req.text.length || s.reply.startsWith("END")) ? s.reply : null;

  let s = await deps.store.get<Session>(key);
  let again = repeated(s);
  if (again) return { reply: again, log: null };

  // Gateways repeat a request when the answer is slow: only the first one may act.
  if (!(await deps.store.lock(`l:${req.phone}:${req.sessionId}:${req.text.length}`, 30))) {
    for (let i = 0; i < 50 && !again; i++) {
      await new Promise((r) => setTimeout(r, 100));
      again = repeated(await deps.store.get<Session>(key));
    }
    const locale = s?.locale ?? "en";
    return { reply: again ?? `END ${clip(TEXTS.serviceDown[locale])}`, log: null };
  }
  // The first request may have finished between the read and the lock.
  s = await deps.store.get<Session>(key);
  again = repeated(s);
  if (again) return { reply: again, log: null };

  const fresh = !s;
  s ??= {
    id: req.sessionId,
    phone: req.phone,
    startedAt: now(),
    locale: "en",
    role: null,
    me: null,
    stack: [],
    pages: [],
    options: [],
    page: 0,
    data: {},
    pinOkUntil: 0,
    seen: 0,
    reply: "",
    steps: [],
  };
  const ctx = new Ctx(s, deps.api, deps.secret, now);

  let reply: string;
  let outcome: SessionOutcome = null;
  try {
    let screen: Screen;
    if (fresh) {
      // Also for a dial with extra input (*789*1#) or after a lost session: start at the first screen.
      s.me = await ctx.call("me", {});
      s.locale = s.me.locale;
      const first = firstState(s);
      s.stack = [first];
      const draft = await deps.store.get<Draft>(draftKey(s.phone));
      if (draft && !first.startsWith("END") && first !== "LANG_FIRST") {
        s.data.draft = draft;
        s.locale = draft.locale;
        s.stack = ["RESUME"];
      }
      screen = await show(ctx);
    } else {
      const input = req.text.slice(s.seen ? s.seen + 1 : 0).trim();
      const id = s.stack.at(-1)!;
      s.steps.push({
        state: id,
        input: STATES[id]!.secret && input !== "0" && input !== "00" ? "****" : input.slice(0, 60),
        at: new Date(now()).toISOString(),
      });
      screen = await step(ctx, input);
    }
    reply = `${screen.end ? "END" : "CON"} ${screen.text}`;
    if (screen.end) outcome = "COMPLETED";
  } catch (e) {
    if (e instanceof ChannelError) {
      reply = `END ${clip(e.message)}`;
      outcome = "COMPLETED";
    } else {
      deps.onError?.(e);
      reply = `END ${clip(ctx.t("serviceDown"))}`;
      outcome = "ERROR";
    }
  }

  s.reply = reply;
  s.seen = req.text.length;
  await deps.store.set(key, s, SESSION_TTL_SEC);

  const top = s.stack.at(-1) ?? "START";
  if (outcome !== "ERROR" && top !== "PIN" && top !== "RESUME") {
    const { draft: _draft, pinNext: _next, newPin: _pin, ...data } = s.data;
    // Only unfinished work: someone who just read their balance starts at the menu next time.
    const unfinished =
      !outcome &&
      !NOT_RESUMABLE.test(top) &&
      (!!STATES[top]?.input || (s.options.length > 0 && Object.keys(data).length > 0));
    if (unfinished) {
      const draft: Draft = { stack: s.stack, data, locale: s.locale, role: s.role };
      await deps.store.set(draftKey(s.phone), draft, DRAFT_TTL_SEC);
    } else await deps.store.del(draftKey(s.phone));
  }
  return {
    reply,
    log: {
      sessionId: s.id,
      phone: s.phone,
      steps: s.steps,
      lastState: top,
      outcome,
      durationMs: now() - s.startedAt,
    },
  };
}

function firstState(s: Session): StateId {
  const me = s.me!;
  if (me.blocked) return "END_BLOCKED";
  if (!me.registered) return "LANG_GUEST";
  if (!me.roles.length) return "END_USE_APP";
  if (!me.pinSet) return "LANG_FIRST";
  if (me.roles.length > 1 && !s.role) return "ROLE";
  s.role ??= me.roles[0]!;
  return `HOME_${s.role}`;
}

interface Screen {
  text: string;
  end: boolean;
}

/** Draw the state on top of the stack (asking for the PIN first when it shows personal data). */
async function show(ctx: Ctx, notice = ""): Promise<Screen> {
  const { s } = ctx;
  let id = s.stack.at(-1)!;
  // Also for screens reached from a protected one, e.g. an amount shown again after a dropped session.
  if (id !== "PIN" && s.pinOkUntil < ctx.now() && s.stack.some((x) => STATES[x]?.pin)) {
    s.data.pinNext = id;
    id = "PIN";
    s.stack[s.stack.length - 1] = id;
  }
  const state = STATES[id];
  if (!state) throw new Error(`Unknown USSD state ${id}`);
  const view = await state.view(ctx);
  const text = notice ? `${notice}\n${view.text}` : view.text;
  if (view.end) return { text: clip(text), end: true };
  s.options = view.options ?? [];
  s.pages = compose(text, s.options, {
    back: s.stack.length > 1 ? ctx.t("back") : null,
    more: ctx.t("more"),
  });
  s.page = 0;
  return { text: s.pages[0]!.text, end: false };
}

async function step(ctx: Ctx, input: string): Promise<Screen> {
  const { s } = ctx;
  if (s.stack.length > 1 && (input === "0" || input === "00")) {
    s.stack = input === "00" ? s.stack.slice(0, 1) : s.stack.slice(0, -1);
    if (s.stack.length === 1) s.data = {};
    return show(ctx);
  }
  const page = s.pages[s.page]!;
  if (input === "98" && page.more) {
    s.page++;
    return { text: s.pages[s.page]!.text, end: false };
  }

  const state = STATES[s.stack.at(-1)!]!;
  let next: Outcome;
  if (state.input) {
    try {
      next = await state.input(ctx, input);
    } catch (e) {
      // Something the person can correct: say so and let them try again.
      if (e instanceof ChannelError && e.code === "VALIDATION") next = { again: e.message };
      else throw e;
    }
  } else {
    const index = Object.hasOwn(page.keys, input) ? page.keys[input] : undefined;
    const chosen = index === undefined ? undefined : s.options[index];
    if (!chosen) next = { again: ctx.t("badChoice") };
    else {
      ctx.set(chosen.set ?? {});
      next = { go: chosen.go };
    }
  }

  if ("end" in next) return { text: clip(next.end), end: true };
  if ("again" in next) return show(ctx, next.again);
  if (next.go === "@FIRST") s.stack = [firstState(s)];
  else if (next.go === "@DRAFT") {
    const draft = s.data.draft as Draft;
    s.locale = draft.locale;
    s.role = draft.role;
    s.stack = draft.stack;
    s.data = draft.data;
  } else if (next.go === "@PIN_OK") s.stack[s.stack.length - 1] = s.data.pinNext as StateId;
  else if (isMenuStart(next.go)) s.stack = [next.go];
  else s.stack.push(next.go);
  return show(ctx);
}
