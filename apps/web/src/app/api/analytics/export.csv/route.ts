import { getTranslations } from "next-intl/server";
import { prisma } from "@agrilink/db";
import { MIN_GROUP } from "@/lib/analytics";
import { csvResponse } from "@/lib/csv";
import { labelText, statText } from "@/components/analytics/view";
import { periodFor } from "@/server/analytics/period";
import { moduleReport } from "@/server/analytics/report";
import { modulesFor } from "@/server/analytics/scope";
import { api } from "@/server/api";
import { audit } from "@/server/audit";
import { requireActor } from "@/server/auth/actor";
import { forbidden } from "@/server/errors";

export const dynamic = "force-dynamic";

const cell = (v: number | null, few: boolean | undefined) =>
  few ? `<${MIN_GROUP}` : v == null ? "" : +v.toFixed(2);

/** The numbers on the analytics page, with who took them and when. Same limits as on screen. */
export const GET = api(async (request: Request) => {
  const { actor, user } = await requireActor();
  const allowed = modulesFor(actor);
  if (!allowed.length) throw forbidden();
  const q = new URL(request.url).searchParams;
  const modules = allowed.filter((m) => !q.get("module") || m === q.get("module"));
  const period = periodFor(q.get("period") ?? undefined);
  const platform = actor.role === "SUPER_ADMIN" || actor.role === "PROGRAMME_OFFICER";
  const district =
    platform && q.get("district")
      ? await prisma.district.findUnique({ where: { code: q.get("district")! } })
      : null;
  const t = (await getTranslations()) as never;
  const tr = t as (key: string) => string;
  const rows: unknown[][] = [];
  for (const m of modules) {
    const name = tr(`analytics.m.${m}`);
    const r = await moduleReport(actor, m, { period, districtId: district?.id });
    for (const s of r.stats)
      rows.push([name, statText(t, s.key), "", "", cell(s.value, s.few), s.unit]);
    for (const c of r.charts)
      for (const row of c.rows)
        row.values.forEach((v, i) =>
          rows.push([
            name,
            tr(`analytics.c.${c.key}`),
            labelText(t, row.label),
            c.series[i] ? labelText(t, c.series[i]) : "",
            cell(v, row.few),
            c.unit,
          ]),
        );
  }
  const now = new Date();
  await prisma.$transaction((tx) =>
    audit(tx, {
      actor,
      action: "analytics.exported",
      entity: "Analytics",
      entityId: modules.length === 1 ? modules[0]! : "all",
      after: { period: period.key, district: district?.code ?? null, rows: rows.length },
    }),
  );
  rows.push(["", `Exported by ${user.name ?? user.id}, ${now.toISOString()}`, "", "", "", ""]);
  return csvResponse(
    `analytics-${modules.length === 1 ? modules[0] : "all"}-${period.key}`,
    ["module", "measure", "group", "series", "value", "unit"],
    rows,
  );
});
