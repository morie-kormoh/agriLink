import { getTranslations } from "next-intl/server";
import type { Chart, Label } from "@/lib/analytics";
import { formatDate } from "@/lib/format";
import type { Period } from "@/server/analytics/period";
import type { ChartView } from "./chart";

type T = Awaited<ReturnType<typeof getTranslations<never>>>;
/** Labels come from the queries as keys, so this is the one place where a key is not checked. */
const tr = (t: T, key: string) => (t as unknown as (k: string) => string)(key);
export const labelText = (t: T, l: Label) => (typeof l === "string" ? l : tr(t, l.t));

/** Translate a chart for the client. */
export async function toView(c: Chart, period: Pick<Period, "bucket">): Promise<ChartView> {
  const t = (await getTranslations()) as unknown as T;
  const month = period.bucket === "month";
  return {
    title: tr(t, `analytics.c.${c.key}`),
    hint: c.kind === "bars" ? undefined : tr(t, `analytics.per.${period.bucket}`),
    kind: c.kind,
    unit: c.unit,
    series: c.series.map((s) => labelText(t, s)),
    rows: c.rows.map((r) => {
      const label = labelText(t, r.label);
      if (c.kind === "bars") return { ...r, label, short: label };
      return {
        ...r,
        label: formatDate(
          label,
          month
            ? { month: "long", year: "numeric" }
            : { day: "numeric", month: "short", year: "numeric" },
        ),
        short: formatDate(label, month ? { month: "short" } : { day: "numeric", month: "short" }),
      };
    }),
  };
}
export const statText = (t: T, key: string) => tr(t, `analytics.s.${key}`);
