import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRightIcon, DownloadIcon } from "lucide-react";
import { notFound } from "next/navigation";
import { prisma } from "@agrilink/db";
import { PageHeader, StatStrip } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { cn } from "@agrilink/ui/lib/utils";
import type { Actor } from "@agrilink/validation/permissions";
import { type Stat, formatValue } from "@/lib/analytics";
import { PERIODS, periodFor } from "@/server/analytics/period";
import { homeCharts, moduleReport, overview } from "@/server/analytics/report";
import { type ModuleKey, modulesFor } from "@/server/analytics/scope";
import { ChartCard } from "./chart";
import { DistrictFilter } from "./district-filter";
import { statText, toView } from "./view";

export type AnalyticsSearch = { module?: string; period?: string; district?: string };

/** One page for every role: what it shows is decided in server/analytics/scope.ts. */
export async function AnalyticsPage({
  actor,
  base,
  search,
  title,
}: {
  actor: Actor;
  base: string;
  search: AnalyticsSearch;
  title?: string;
}) {
  const modules = modulesFor(actor);
  if (!modules.length) notFound();
  const t = await getTranslations();
  const period = periodFor(search.period);
  const platform = actor.role === "SUPER_ADMIN" || actor.role === "PROGRAMME_OFFICER";
  const districts = platform
    ? await prisma.district.findMany({
        select: { id: true, code: true, name: true },
        orderBy: { name: "asc" },
      })
    : [];
  const district = districts.find((d) => d.code === search.district);
  // With one module there is nothing to compare: show it straight away.
  const module =
    modules.find((m) => m === search.module) ?? (modules.length === 1 ? modules[0] : undefined);
  const filter = { period, districtId: district?.id };
  const href = (p: AnalyticsSearch, path = base) => {
    const q = new URLSearchParams();
    const all = { module, period: period.key, district: district?.code, ...p };
    for (const [k, v] of Object.entries(all)) if (v && v !== "12m") q.set(k, v);
    return q.size ? `${path}?${q}` : path;
  };
  const tab = (on: boolean) =>
    cn(
      "flex min-h-10 shrink-0 items-center rounded-lg px-3 text-sm font-medium whitespace-nowrap lg:px-2.5",
      on
        ? "bg-indigo text-white dark:bg-primary dark:text-primary-foreground"
        : "hover:bg-secondary",
    );

  return (
    <>
      <PageHeader
        title={title ?? t("analytics.title")}
        description={t(
          actor.role === "PROGRAMME_OFFICER" ? "analytics.subtitleProgramme" : "analytics.subtitle",
        )}
        actions={
          <Button asChild variant="outline">
            <a href={href({}, "/api/analytics/export.csv")} download>
              <DownloadIcon /> CSV
            </a>
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <nav aria-label={t("analytics.period")} className="bg-card flex rounded-xl border p-1">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={href({ period: p })}
              aria-current={p === period.key ? "true" : undefined}
              className={tab(p === period.key)}
            >
              {t(`analytics.periods.${p}`)}
            </Link>
          ))}
        </nav>
        {platform ? (
          <DistrictFilter
            label={t("farmer.fields.district")}
            all={t("analytics.allDistricts")}
            value={district?.code ?? ""}
            options={districts}
          />
        ) : null}
      </div>
      {modules.length > 1 ? (
        <nav
          aria-label={t("analytics.modules")}
          className="bg-card mb-6 flex gap-1 overflow-x-auto rounded-xl border p-1 md:flex-wrap"
        >
          <Link
            href={href({ module: undefined })}
            aria-current={module ? undefined : "page"}
            className={tab(!module)}
          >
            {t("analytics.overview")}
          </Link>
          {modules.map((m) => (
            <Link
              key={m}
              href={href({ module: m })}
              aria-current={m === module ? "page" : undefined}
              className={tab(m === module)}
            >
              {t(`analytics.m.${m}`)}
            </Link>
          ))}
        </nav>
      ) : null}

      {module ? (
        <ModuleReport actor={actor} module={module} filter={filter} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {(await overview(actor, filter)).map(async (part) => (
            <section key={part.module} className="bg-card flex min-w-0 flex-col rounded-xl border">
              <div className="flex items-center justify-between gap-2 px-4 pt-3 sm:px-5">
                <h2 className="font-display text-lg font-bold">
                  {t(`analytics.m.${part.module}`)}
                </h2>
                <Button asChild variant="ghost" size="sm">
                  <Link
                    href={href({ module: part.module })}
                    aria-label={`${t("analytics.more")}: ${t(`analytics.m.${part.module}`)}`}
                  >
                    {t("analytics.more")} <ArrowRightIcon />
                  </Link>
                </Button>
              </div>
              <Numbers stats={part.stats} className="rounded-none border-x-0 border-t-0" />
              <ChartCard
                chart={await toView(part.chart, period)}
                className="flex-1 border-0 bg-transparent"
              />
            </section>
          ))}
        </div>
      )}
      <p className="text-muted-foreground mt-6 text-xs">{t("analytics.footnote")}</p>
    </>
  );
}

async function ModuleReport({
  actor,
  module,
  filter,
}: {
  actor: Actor;
  module: ModuleKey;
  filter: Parameters<typeof moduleReport>[2];
}) {
  const r = await moduleReport(actor, module, filter);
  return (
    <div className="space-y-4">
      <Numbers stats={r.stats} />
      <div className="grid gap-4 lg:grid-cols-2">
        {await Promise.all(
          r.charts.map(async (c, i) => (
            <ChartCard
              key={c.key}
              chart={await toView(c, filter.period)}
              className={i === 0 ? "lg:col-span-2" : undefined}
            />
          )),
        )}
      </div>
    </div>
  );
}

async function Numbers({ stats, className }: { stats: Stat[]; className?: string }) {
  const t = await getTranslations();
  return (
    <StatStrip
      className={className}
      items={stats.map((s) => ({
        label: statText(t as never, s.key),
        value: formatValue(s.value, s.unit, s.few),
      }))}
    />
  );
}

/** Charts on a role's home page, with the way to the full analytics. */
export async function HomeCharts({
  actor,
  picks,
  href,
}: {
  actor: Actor;
  /** Module and the number of its chart (server/analytics/kpis.ts) */
  picks: [ModuleKey, number][];
  href: string;
}) {
  const charts = await homeCharts(actor, picks);
  if (!charts.length) return null;
  const t = await getTranslations("analytics");
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <h2 className="text-xl font-bold">{t("periods.12m")}</h2>
        <Button asChild variant="outline" size="sm">
          <Link href={href}>
            {t("open")} <ArrowRightIcon />
          </Link>
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {await Promise.all(
          charts.map(async (c) => (
            <ChartCard key={c.key} chart={await toView(c, { bucket: "month" })} />
          )),
        )}
      </div>
    </section>
  );
}
