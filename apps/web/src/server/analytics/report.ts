import "server-only";
import type { Actor } from "@agrilink/validation/permissions";
import type { Chart, Report, Stat } from "@/lib/analytics";
import { forbidden } from "../errors";
import { KPIS } from "./kpis";
import { type Period, periodFor } from "./period";
import { type ModuleKey, modulesFor, scopeFor } from "./scope";

export interface AnalyticsFilter {
  period: Period;
  districtId?: string;
}

/** Everything about one module. */
export async function moduleReport(
  actor: Actor,
  module: ModuleKey,
  f: AnalyticsFilter,
): Promise<Report> {
  const m = KPIS[module](scopeFor(actor, module, f.period, f.districtId));
  const [stats, ...charts] = await Promise.all([m.stats(), ...m.charts.map((c) => c())]);
  return { stats, charts };
}

export interface OverviewPart {
  module: ModuleKey;
  stats: Stat[];
  chart: Chart;
}
/** The two main numbers and the main chart of every module the reader may see. */
export async function overview(actor: Actor, f: AnalyticsFilter): Promise<OverviewPart[]> {
  const modules = modulesFor(actor);
  if (!modules.length) throw forbidden();
  return Promise.all(
    modules.map(async (module) => {
      const m = KPIS[module](scopeFor(actor, module, f.period, f.districtId));
      const [stats, chart] = await Promise.all([m.stats(), m.charts[0]!()]);
      return { module, stats: stats.slice(0, 2), chart };
    }),
  );
}

/** Charts for a home page; empty when the role has no analytics. */
export async function homeCharts(actor: Actor, picks: [ModuleKey, number][]): Promise<Chart[]> {
  const allowed = modulesFor(actor);
  const period = periodFor("12m");
  return Promise.all(
    picks
      .filter(([m]) => allowed.includes(m))
      .map(([m, i]) => KPIS[m](scopeFor(actor, m, period)).charts[i]!()),
  );
}
