import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { SmartphoneIcon } from "lucide-react";
import { EmptyState, PageHeader, StatusBadge } from "@agrilink/ui/components/blocks";
import { Input } from "@agrilink/ui/components/input";
import { formatSlPhone } from "@agrilink/validation";
import { Pagination } from "@/components/pagination";
import { formatDateTime } from "@/lib/format";
import { requirePortal } from "@/server/auth/actor";
import { searchUssdSessions } from "@/server/channel/sessions";
import { simulatorEnabled } from "@/server/channel/simulator";

const OUTCOMES = ["COMPLETED", "TIMEOUT", "ERROR", "OPEN"] as const;
const TONE = {
  COMPLETED: "success",
  TIMEOUT: "warning",
  ERROR: "destructive",
  OPEN: "info",
} as const;

/** USSD sessions for support: where did the person stop? PINs and codes are hidden. */
export default async function UssdLogPage({
  searchParams,
}: {
  searchParams: Promise<{ phone?: string; outcome?: string; page?: string }>;
}) {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("ussdLog");
  const sp = await searchParams;
  const r = await searchUssdSessions(actor, {
    phone: sp.phone,
    outcome: OUTCOMES.find((o) => o === sp.outcome),
    page: Number(sp.page) || 1,
  });
  const numbers = [
    [t("sessions"), String(r.week.sessions)],
    [t("completion"), r.week.completionPct === null ? "–" : `${r.week.completionPct}%`],
    [t("steps"), String(r.week.avgSteps)],
    [t("timeouts"), String(r.week.timeouts)],
  ];
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <dl className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {numbers.map(([label, value]) => (
          <div key={label} className="bg-card rounded-xl border p-4">
            <dt className="text-slate text-sm">{label}</dt>
            <dd className="text-2xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-slate mb-4 text-sm">
        {t("week")}
        {r.week.droppedAt.length
          ? ` · ${t("droppedAt")}: ${r.week.droppedAt.map((d) => `${d.state} (${d.count})`).join(", ")}`
          : ""}
        {simulatorEnabled() ? (
          <>
            {" · "}
            <Link href="/simulator" className="text-primary font-semibold underline">
              {t("simulator")}
            </Link>
          </>
        ) : null}
      </p>
      <form className="mb-4 flex flex-wrap items-end gap-3 text-sm">
        <div className="space-y-1">
          <label htmlFor="phone">{t("phone")}</label>
          <Input id="phone" name="phone" inputMode="tel" defaultValue={sp.phone ?? ""} />
        </div>
        <div className="space-y-1">
          <label htmlFor="outcome" className="block">
            {t("outcome")}
          </label>
          <select
            id="outcome"
            name="outcome"
            defaultValue={sp.outcome ?? ""}
            className="border-input bg-card min-h-10 rounded-lg border px-2"
          >
            <option value="">{t("any")}</option>
            {OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {t(`o_${o}`)}
              </option>
            ))}
          </select>
        </div>
        <button className="bg-primary text-primary-foreground min-h-10 rounded-lg px-4 font-semibold">
          {t("search")}
        </button>
      </form>
      {r.rows.length ? (
        <ul className="bg-card divide-y rounded-xl border">
          {r.rows.map((s) => {
            const o = (s.outcome ?? "OPEN") as keyof typeof TONE;
            return (
              <li key={s.id}>
                <details className="px-4 py-3 text-sm">
                  <summary className="cursor-pointer">
                    <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="font-semibold">{formatSlPhone(s.phone)}</span>
                      <span className="text-slate">{formatDateTime(s.createdAt)}</span>
                      <StatusBadge tone={TONE[o]}>{t(`o_${o}`)}</StatusBadge>
                      <span className="text-slate">
                        {t("stepCount", { count: s.stepCount })} · {s.lastState}
                      </span>
                    </span>
                  </summary>
                  <ol className="mt-2 space-y-0.5 pl-4 font-mono text-xs">
                    {s.steps.map((x, i) => (
                      <li key={i} className="break-words">
                        {x.at.slice(11, 19)} {x.state} → {x.input}
                      </li>
                    ))}
                  </ol>
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={SmartphoneIcon} title={t("none")} />
      )}
      <Pagination
        page={r.page}
        pages={r.pages}
        total={r.total}
        searchParams={sp}
        basePath="/admin/ussd"
      />
    </>
  );
}
