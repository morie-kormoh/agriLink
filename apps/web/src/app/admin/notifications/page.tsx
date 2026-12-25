import { getTranslations } from "next-intl/server";
import { MessageSquareTextIcon } from "lucide-react";
import { EmptyState, PageHeader, StatStrip, StatusBadge } from "@agrilink/ui/components/blocks";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import { formatSlPhone } from "@agrilink/validation";
import { ResendButton } from "@/components/notifications/admin-client";
import { FilterBar, FilterField, SearchInput } from "@/components/filter-bar";
import { Pagination } from "@/components/pagination";
import { formatDateTime } from "@/lib/format";
import { requirePortal } from "@/server/auth/actor";
import { NOTIFICATION_STATUSES, searchNotifications } from "@/server/notify/service";

const TONE = {
  QUEUED: "warning",
  SENT: "info",
  DELIVERED: "success",
  FAILED: "destructive",
  SUPPRESSED: "muted",
} as const;

/** SMS log for support: find what a person received, and send it again. */
export default async function NotificationLogPage({
  searchParams,
}: {
  searchParams: Promise<{ phone?: string; status?: string; page?: string }>;
}) {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("notifications.log");
  const sp = await searchParams;
  const r = await searchNotifications(actor, {
    phone: sp.phone,
    status: sp.status,
    page: Number(sp.page) || 1,
  });
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <StatStrip
        className="mb-2"
        items={NOTIFICATION_STATUSES.map((s) => ({
          label: t(`s_${s}`),
          value: (r.week[s] ?? 0).toLocaleString("en"),
          tone: s === "FAILED" && r.week[s] ? "danger" : undefined,
        }))}
      />
      <p className="text-slate mb-5 text-sm">
        {t("week")} · {t("parts", { count: r.weekSegments })}
      </p>
      <FilterBar
        basePath="/admin/notifications"
        active={!!(sp.phone || sp.status)}
        submit={t("search")}
      >
        <FilterField id="phone" label={t("phone")} wide className="sm:max-w-xs">
          <SearchInput id="phone" name="phone" inputMode="tel" defaultValue={sp.phone ?? ""} />
        </FilterField>
        <FilterField id="status" label={t("status")} className="col-span-2 sm:w-40">
          <NativeSelect id="status" name="status" defaultValue={sp.status ?? ""}>
            <option value="">{t("any")}</option>
            {NOTIFICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`s_${s}`)}
              </option>
            ))}
          </NativeSelect>
        </FilterField>
      </FilterBar>
      {r.rows.length ? (
        <div className="bg-card relative overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="text-slate border-b text-left">
              <tr>
                <th className="px-4 py-3 font-semibold">{t("time")}</th>
                <th className="px-4 py-3 font-semibold">{t("to")}</th>
                <th className="px-4 py-3 font-semibold">{t("message")}</th>
                <th className="px-4 py-3 font-semibold">{t("status")}</th>
                <th className="px-4 py-3">
                  <span className="sr-only">{t("resend")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {r.rows.map((n) => (
                <tr key={n.id} className="align-top">
                  <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(n.createdAt)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {n.phone ? formatSlPhone(n.phone) : ""}
                  </td>
                  <td className="min-w-64 px-4 py-3">
                    <span className="break-words">{n.renderedBody}</span>
                    <span className="text-slate block font-mono text-xs">{n.templateKey}</span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={TONE[n.status]}>{t(`s_${n.status}`)}</StatusBadge>
                    {n.status === "QUEUED" && n.sendAfter > n.createdAt ? (
                      <span className="text-slate block text-xs">
                        {t("waitsUntil", { time: formatDateTime(n.sendAfter) })}
                      </span>
                    ) : null}
                    {n.error ? <span className="text-kola block text-xs">{n.error}</span> : null}
                    {n.attempts > 1 ? (
                      <span className="text-slate block text-xs">
                        {t("attempts")}: {n.attempts}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {!n.sensitive && n.status !== "QUEUED" ? <ResendButton id={n.id} /> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={MessageSquareTextIcon} title={t("none")} />
      )}
      <Pagination
        page={r.page}
        pages={r.pages}
        total={r.total}
        searchParams={sp}
        basePath="/admin/notifications"
      />
    </>
  );
}
