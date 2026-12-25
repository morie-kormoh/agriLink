import { toGsm } from "@agrilink/i18n/gsm";

/** Feature phones show 160 characters; more than 6 options is hard to read. */
export const MAX_SCREEN = 160;
export const MAX_OPTIONS = 6;

export interface Page {
  text: string;
  /** Keys that work on this page → index in the options list */
  keys: Record<string, number>;
  more: boolean;
}

export interface Line {
  /** Fixed key ("0" on the home menu); others are numbered 1, 2, 3… */
  key?: string;
  label: string;
}

/** Words of a text in pieces of at most `max` characters. */
function chunks(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of text.split(/(?<=\s)/)) {
    if (cur && (cur + word).trimEnd().length > max) {
      out.push(cur.trimEnd());
      cur = "";
    }
    cur += word;
    while (cur.trimEnd().length > max) {
      out.push(cur.slice(0, max));
      cur = cur.slice(max);
    }
  }
  if (cur.trim() || !out.length) out.push(cur.trimEnd());
  return out;
}

/** Cut a text to fit one screen (final messages can't have a second page). */
export function clip(text: string, max = MAX_SCREEN): string {
  const t = toGsm(text);
  return t.length <= max ? t : `${t.slice(0, max - 3).trimEnd()}...`;
}

/**
 * Lay out a text, its options and the navigation line on as many pages as needed.
 * Every page is plain GSM-7 text of at most 160 characters with at most 6 options.
 */
export function compose(
  rawText: string,
  options: Line[],
  nav: { back: string | null; more: string },
): Page[] {
  const text = toGsm(rawText).trim();
  const back = nav.back ? toGsm(nav.back) : "";
  const more = toGsm(nav.more);
  let n = 0;
  const lines = options.map((o, i) => {
    const key = o.key ?? String(++n);
    return { key, i, line: `${key} ${toGsm(o.label)}`.slice(0, 60).trimEnd() };
  });
  const join = (...parts: string[]) => parts.filter(Boolean).join("\n");

  const whole = join(text, ...lines.map((l) => l.line), back);
  if (
    whole.length <= MAX_SCREEN &&
    lines.length <= MAX_OPTIONS + (options.some((o) => o.key) ? 1 : 0)
  )
    return [{ text: whole, keys: Object.fromEntries(lines.map((l) => [l.key, l.i])), more: false }];

  const room = MAX_SCREEN - join(" ", more, back).length;
  const bodies: { body: string; keys: Record<string, number> }[] = [];
  const texts = chunks(text, room);
  for (const t of texts) bodies.push({ body: t, keys: {} });
  for (const l of lines) {
    const page = bodies[bodies.length - 1]!;
    const next = join(page.body, l.line);
    if (next.length <= room && Object.keys(page.keys).length < MAX_OPTIONS) {
      page.body = next;
      page.keys[l.key] = l.i;
    } else bodies.push({ body: l.line, keys: { [l.key]: l.i } });
  }
  return bodies.map((b, i) => {
    const last = i === bodies.length - 1;
    return { text: join(b.body, last ? "" : more, back), keys: b.keys, more: !last };
  });
}
