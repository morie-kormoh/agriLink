/** Shapes shared by the analytics queries, the charts and the CSV export (module 11). */
export type Unit = "n" | "le" | "pct" | "pts" | "min";
/** Plain text (a district, a crop) or a translation key. */
export type Label = string | { t: string };

export interface Stat {
  /** analytics.s.<key> */
  key: string;
  unit: Unit;
  /** null: nothing to measure yet */
  value: number | null;
  /** Too few people to show (small-cell rule) */
  few?: boolean;
}
export interface ChartRow {
  label: Label;
  values: (number | null)[];
  few?: boolean;
}
export interface Chart {
  /** analytics.c.<key> */
  key: string;
  /** time: one column per period · stack: columns in parts · lines: series over time · bars: categories */
  kind: "time" | "stack" | "lines" | "bars";
  unit: Unit;
  series: Label[];
  rows: ChartRow[];
}
export interface Report {
  stats: Stat[];
  charts: Chart[];
}

/** Groups smaller than this could be recognised (docs/module/11 §6). */
export const MIN_GROUP = 5;

const compact = (n: number) =>
  Math.abs(n) >= 1e6
    ? `${+(n / 1e6).toFixed(1)}m`
    : Math.abs(n) >= 1e3
      ? `${+(n / 1e3).toFixed(Math.abs(n) >= 1e5 ? 0 : 1)}k`
      : n.toLocaleString("en", { maximumFractionDigits: 0 });

export function formatValue(v: number | null | undefined, unit: Unit, few = false, short = false) {
  if (few) return `<${MIN_GROUP}`;
  if (v == null) return "—";
  switch (unit) {
    case "le":
      return `Le ${short ? compact(v) : v.toLocaleString("en", { maximumFractionDigits: 0 })}`;
    case "pct":
      return `${+v.toFixed(1)}%`;
    case "pts":
      return `${v > 0 ? "+" : ""}${+v.toFixed(1)} pts`;
    case "min":
      return v >= 90 ? `${+(v / 60).toFixed(1)} h` : `${Math.round(v)} min`;
    default:
      return short ? compact(v) : v.toLocaleString("en", { maximumFractionDigits: 1 });
  }
}

/** Round number at or above the largest value, and the steps up to it. */
export function niceScale(max: number, steps = 4) {
  if (!(max > 0)) return { top: 1, ticks: [0, 1] };
  const raw = max / steps;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const top = Math.ceil(max / step - 1e-9) * step;
  return {
    top,
    ticks: Array.from(
      { length: Math.round(top / step) + 1 },
      (_, i) => +(i * step).toPrecision(12),
    ),
  };
}
