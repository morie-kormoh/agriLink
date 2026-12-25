"use client";

import { useId, useState } from "react";
import { TableIcon, ChartColumnIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@agrilink/ui/components/button";
import { cn } from "@agrilink/ui/lib/utils";
import { type Chart, type Unit, formatValue, niceScale } from "@/lib/analytics";

/** A chart with its labels already translated. */
export interface ChartView {
  title: string;
  hint?: string;
  kind: Chart["kind"];
  unit: Unit;
  series: string[];
  /** `short` goes under the axis, `label` in the tooltip and the table */
  rows: { label: string; short: string; values: (number | null)[]; few?: boolean }[];
}

const COLORS = [1, 2, 3, 4, 5].map((n) => `var(--chart-${n})`);
const HEIGHT = 200;

/** Chart card: legend for two or more series, tooltip on hover and arrow keys, and always a table. */
export function ChartCard({ chart, className }: { chart: ChartView; className?: string }) {
  const t = useTranslations("analytics");
  const [table, setTable] = useState(false);
  const id = useId();
  const empty = chart.rows.every((r) => !r.few && r.values.every((v) => !v));
  const few = chart.rows.some((r) => r.few);
  return (
    <section
      aria-labelledby={id}
      className={cn("bg-card flex min-w-0 flex-col rounded-xl border p-4 sm:p-5", className)}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 id={id} className="font-semibold">
            {chart.title}
          </h3>
          {chart.hint ? <p className="text-muted-foreground text-xs">{chart.hint}</p> : null}
        </div>
        {empty ? null : (
          <Button
            variant="ghost"
            size="icon"
            className="-mt-1 shrink-0"
            aria-pressed={table}
            aria-label={`${table ? t("showChart") : t("showTable")}: ${chart.title}`}
            onClick={() => setTable(!table)}
          >
            {table ? <ChartColumnIcon /> : <TableIcon />}
          </Button>
        )}
      </div>
      {empty ? (
        <p className="text-muted-foreground flex min-h-24 flex-1 items-center justify-center text-sm">
          {t("noData")}
        </p>
      ) : table ? (
        <ChartTable chart={chart} />
      ) : (
        <>
          {chart.series.length > 1 ? <Legend chart={chart} /> : null}
          {chart.kind === "bars" ? <Bars chart={chart} /> : <OverTime chart={chart} />}
        </>
      )}
      {few ? <p className="text-muted-foreground mt-3 text-xs">{t("fewNote")}</p> : null}
    </section>
  );
}

function Legend({ chart }: { chart: ChartView }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {chart.series.map((s, i) => (
        <li key={s} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={chart.kind === "lines" ? "h-0.5 w-3.5 rounded" : "size-2.5 rounded-sm"}
            style={{ background: COLORS[i] }}
          />
          {s}
        </li>
      ))}
    </ul>
  );
}

function ChartTable({ chart }: { chart: ChartView }) {
  const t = useTranslations("analytics");
  const heads = chart.series.length ? chart.series : [chart.title];
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-left">
            <th className="py-1.5 pr-3 font-medium">
              {chart.kind === "bars" ? t("group.title") : t("from")}
            </th>
            {heads.map((h) => (
              <th key={h} className="py-1.5 pl-3 text-right font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chart.rows.map((r) => (
            <tr key={r.label} className="border-b last:border-0">
              <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                {r.label}
              </th>
              {r.values.map((v, i) => (
                <td key={i} className="py-1.5 pl-3 text-right tabular-nums">
                  {formatValue(v, chart.unit, r.few)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Categories, longest bar first. The value is always written next to its bar. */
function Bars({ chart }: { chart: ChartView }) {
  const max = Math.max(...chart.rows.map((r) => r.values[0] ?? 0), chart.unit === "pct" ? 100 : 0);
  return (
    <ul className="space-y-0.5">
      {chart.rows.map((r) => {
        const v = r.values[0] ?? 0;
        return (
          <li
            key={r.label}
            className="hover:bg-muted/60 grid grid-cols-[minmax(5.5rem,34%)_1fr] items-center gap-3 rounded-md px-1 py-1.5 text-sm"
          >
            <span className="leading-tight break-words">{r.label}</span>
            <span className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 flex-1">
                <span
                  aria-hidden
                  className="block h-4 rounded-r"
                  style={{
                    width: v > 0 ? `max(2px, ${(v / max) * 100}%)` : 0,
                    background: COLORS[0],
                  }}
                />
              </span>
              <span className="min-w-20 shrink-0 text-right whitespace-nowrap tabular-nums">
                {formatValue(r.values[0], chart.unit, r.few)}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Columns, stacked columns or lines with one shared axis. */
function OverTime({ chart }: { chart: ChartView }) {
  const t = useTranslations("analytics");
  const [at, setAt] = useState<number | null>(null);
  const n = chart.rows.length;
  const lines = chart.kind === "lines";
  const total = (i: number) => chart.rows[i]!.values.reduce<number>((s, v) => s + (v ?? 0), 0);
  const { top, ticks } = niceScale(
    Math.max(
      ...chart.rows.map((r, i) => (lines ? Math.max(...r.values.map((v) => v ?? 0)) : total(i))),
    ),
  );
  const y = (v: number) => (v / top) * 100;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  // As many dates as fit without touching.
  const every = Math.ceil(n / 7);
  const row = at == null ? null : chart.rows[at]!;
  const move = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    setAt((i) => Math.min(n - 1, Math.max(0, (i ?? (step > 0 ? -1 : n)) + step)));
  };
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-2 text-xs">
      <div
        className="text-muted-foreground relative w-12 whitespace-nowrap tabular-nums"
        style={{ height: HEIGHT }}
      >
        {ticks.map((v) => (
          <span
            key={v}
            className="absolute right-0 translate-y-1/2 leading-none"
            style={{ bottom: `${y(v)}%` }}
          >
            {formatValue(v, chart.unit, false, true)}
          </span>
        ))}
      </div>
      <div
        role="group"
        tabIndex={0}
        aria-label={`${chart.title}. ${t("keys")}`}
        onKeyDown={move}
        onBlur={() => setAt(null)}
        onPointerLeave={() => setAt(null)}
        className="focus-visible:ring-ring relative rounded-sm outline-none focus-visible:ring-2"
        style={{ height: HEIGHT }}
      >
        {ticks.map((v) => (
          <span
            key={v}
            aria-hidden
            className="border-border absolute inset-x-0 border-t"
            style={{ bottom: `${y(v)}%` }}
          />
        ))}
        {lines ? (
          <Lines chart={chart} x={x} y={y} at={at} />
        ) : (
          <div aria-hidden className="absolute inset-0 flex">
            {chart.rows.map((r, i) => (
              <div key={r.label} className="flex min-w-0 flex-1 items-end justify-center px-px">
                <div
                  className={cn(
                    "flex h-full w-full max-w-6 flex-col justify-end transition-opacity",
                    at != null && at !== i && "opacity-50",
                  )}
                >
                  {r.values
                    .map((v, s) => ({ v: v ?? 0, s }))
                    .filter((p) => p.v > 0)
                    .reverse()
                    .map((p, k) => (
                      <span
                        key={p.s}
                        className={cn(
                          "block w-full",
                          k === 0 ? "rounded-t" : "border-card border-t-2",
                        )}
                        style={{ height: `max(1px, ${y(p.v)}%)`, background: COLORS[p.s] }}
                      />
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
        {/* The whole height of a column reacts, not just the painted part. */}
        <div aria-hidden className="absolute inset-0 flex">
          {chart.rows.map((r, i) => (
            <span
              key={r.label}
              className="flex-1"
              onPointerEnter={() => setAt(i)}
              onPointerDown={() => setAt(i)}
            />
          ))}
        </div>
        {row && at != null ? (
          <div
            role="status"
            className={cn(
              "bg-popover text-popover-foreground pointer-events-none absolute top-0 z-10 min-w-32 rounded-lg border px-3 py-2 shadow-md",
              at >= n / 2 ? "-translate-x-[calc(100%+0.75rem)]" : "translate-x-3",
            )}
            style={{ left: `${x(at)}%` }}
          >
            <p className="text-muted-foreground mb-1 whitespace-nowrap">{row.label}</p>
            {row.few ? (
              <p className="font-semibold">{formatValue(null, chart.unit, true)}</p>
            ) : (
              row.values.map((v, s) => (
                <p key={s} className="flex items-center gap-1.5 whitespace-nowrap">
                  {chart.series.length > 1 ? (
                    <span
                      aria-hidden
                      className="h-0.5 w-3 rounded"
                      style={{ background: COLORS[s] }}
                    />
                  ) : null}
                  <b className="tabular-nums">{formatValue(v, chart.unit)}</b>
                  <span className="text-muted-foreground">{chart.series[s]}</span>
                </p>
              ))
            )}
            {chart.kind === "stack" && !row.few ? (
              <p className="mt-1 border-t pt-1 whitespace-nowrap">
                <b className="tabular-nums">{formatValue(total(at), chart.unit)}</b>{" "}
                <span className="text-muted-foreground">{t("total")}</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <span />
      <div aria-hidden className="text-muted-foreground mt-1.5 flex">
        {chart.rows.map((r, i) => (
          <span key={r.label} className="relative h-4 flex-1">
            {i % every === 0 ? (
              <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">
                {r.short}
              </span>
            ) : null}
          </span>
        ))}
      </div>
    </div>
  );
}

function Lines({
  chart,
  x,
  y,
  at,
}: {
  chart: ChartView;
  x: (i: number) => number;
  y: (v: number) => number;
  at: number | null;
}) {
  const last = chart.rows.length - 1;
  return (
    <div aria-hidden className="absolute inset-0">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full overflow-visible">
        {chart.series.map((s, k) => {
          // A hidden value breaks the line; it is not drawn as zero.
          let pen = false;
          const d = chart.rows
            .map((r, i) => {
              const v = r.values[k];
              if (v == null) {
                pen = false;
                return "";
              }
              const cmd = `${pen ? "L" : "M"}${x(i)} ${100 - y(v)}`;
              pen = true;
              return cmd;
            })
            .join("");
          return (
            <path
              key={s}
              d={d}
              fill="none"
              stroke={COLORS[k]}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>
      {at != null ? (
        <span
          className="bg-muted-foreground/50 absolute inset-y-0 w-px"
          style={{ left: `${x(at)}%` }}
        />
      ) : null}
      {chart.rows.map((r, i) =>
        r.values.map((v, k) => {
          // Dots at the end, under the pointer, and where a value stands alone between hidden ones.
          const alone =
            chart.rows[i - 1]?.values[k] == null && chart.rows[i + 1]?.values[k] == null;
          return v != null && (i === (at ?? last) || alone) ? (
            <span
              key={`${i}-${k}`}
              className="border-card absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2"
              style={{ left: `${x(i)}%`, bottom: `${y(v)}%`, background: COLORS[k] }}
            />
          ) : null;
        }),
      )}
    </div>
  );
}
