/** The date range of a dashboard: fixed presets, so small groups can't be found by comparing ranges. */
export const PERIODS = ["12m", "90d", "30d"] as const;
export type PeriodKey = (typeof PERIODS)[number];

export interface Period {
  key: PeriodKey;
  from: Date;
  to: Date;
  /** What one column covers */
  bucket: "month" | "week" | "day";
  /** Start day of each column, YYYY-MM-DD */
  buckets: string[];
}

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Freetown is on UTC all year. */
export function periodFor(key: string | undefined, now = new Date()): Period {
  const k = PERIODS.find((p) => p === key) ?? "12m";
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (k === "12m") {
    const starts = Array.from({ length: 12 }, (_, i) =>
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + i, 1),
    ).map((t) => new Date(t));
    return { key: k, from: starts[0]!, to: now, bucket: "month", buckets: starts.map(iso) };
  }
  const weekly = k === "90d";
  const monday = today - ((now.getUTCDay() + 6) % 7) * DAY;
  const n = weekly ? 13 : 30;
  const step = weekly ? 7 : 1;
  const starts = Array.from(
    { length: n },
    (_, i) => new Date((weekly ? monday : today) - (n - 1 - i) * step * DAY),
  );
  return {
    key: k,
    from: starts[0]!,
    to: now,
    bucket: weekly ? "week" : "day",
    buckets: starts.map(iso),
  };
}
