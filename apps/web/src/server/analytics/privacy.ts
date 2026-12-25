import { type ChartRow, MIN_GROUP } from "@/lib/analytics";

/** Small-cell rule (docs/module/11 §6): numbers about 1–4 people are not shown. */
export interface Cell extends ChartRow {
  /** Different people (or customers) behind the row */
  people: number;
}

export const tooFew = (people: number) => people > 0 && people < MIN_GROUP;

/**
 * Hide rows about fewer than five people. If only one row were hidden, it could be worked out from the
 * total, so the next smallest is hidden too.
 */
export function hideSmall(cells: Cell[], mask: boolean): ChartRow[] {
  const hide = new Set<Cell>();
  if (mask) {
    for (const c of cells) if (tooFew(c.people)) hide.add(c);
    if (hide.size === 1) {
      const next = cells
        .filter((c) => c.people > 0 && !hide.has(c))
        .sort((a, b) => a.people - b.people)[0];
      if (next) hide.add(next);
    }
  }
  return cells.map((c) =>
    hide.has(c)
      ? { label: c.label, values: c.values.map(() => null), few: true }
      : { label: c.label, values: c.values },
  );
}
