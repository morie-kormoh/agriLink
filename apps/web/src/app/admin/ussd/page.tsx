import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { ChevronRightIcon, SmartphoneIcon } from "lucide-react";
import { EmptyState, PageHeader, StatStrip, StatusBadge } from "@agrilink/ui/components/blocks";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import { formatSlPhone } from "@agrilink/validation";
import { FilterBar, FilterField, SearchInput } from "@/components/filter-bar";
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
      <StatStrip className="mb-2" items={numbers.map(([label, value]) => ({ label, value }))} />
      <p className="text-slate mb-5 text-sm">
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
      <FilterBar basePath="/admin/ussd" active={!!(sp.phone || sp.outcome)} submit={t("search")}>
        <FilterField id="phone" label={t("phone")} wide className="sm:max-w-xs">
          <SearchInput id="phone" name="phone" inputMode="tel" defaultValue={sp.phone ?? ""} />
        </FilterField>
        <FilterField id="outcome" label={t("outcome")} className="col-span-2 sm:w-40">
          <NativeSelect id="outcome" name="outcome" defaultValue={sp.outcome ?? ""}>
            <option value="">{t("any")}</option>
            {OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {t(`o_${o}`)}
              </option>
            ))}
          </NativeSelect>
        </FilterField>
      </FilterBar>
      {r.rows.length ? (
        <ul className="bg-card divide-y overflow-hidden rounded-xl border">
          {r.rows.map((s) => {
            const o = (s.outcome ?? "OPEN") as keyof typeof TONE;
            return (
              <li key={s.id}>
                <details className="group text-sm">
                  <summary className="hover:bg-muted/50 flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                    <ChevronRightIcon
                      aria-hidden
                      className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90"
                    />
                    <span className="grid flex-1 grid-cols-2 items-center gap-x-4 gap-y-1 md:grid-cols-[8rem_10rem_8rem_1fr]">
                      <span className="font-semibold">{formatSlPhone(s.phone)}</span>
                      <span className="text-slate">{formatDateTime(s.createdAt)}</span>
                      <span>
                        <StatusBadge tone={TONE[o]}>{t(`o_${o}`)}</StatusBadge>
                      </span>
                      <span className="text-slate">
                        {t("stepCount", { count: s.stepCount })} · {s.lastState}
                      </span>
                    </span>
                  </summary>
                  <ol className="space-y-0.5 pr-4 pb-3 pl-11 font-mono text-xs">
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
