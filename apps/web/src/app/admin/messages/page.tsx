import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { InboxIcon } from "lucide-react";
import { EmptyState, PageHeader, StatusBadge } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { cn } from "@agrilink/ui/lib/utils";
import { formatSlPhone } from "@agrilink/validation";
import { SearchInput } from "@/components/filter-bar";
import { ChoiceTabs } from "@/components/link-tabs";
import { Pagination } from "@/components/pagination";
import { formatDateTime } from "@/lib/format";
import { requirePortal } from "@/server/auth/actor";
import { SUPPORT_FILTERS, searchChats } from "@/server/support/service";

/** Messages from people, those who wait for an answer first. */
export default async function AdminMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; q?: string; page?: string }>;
}) {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("support");
  const roles = await getTranslations("roles");
  const sp = await searchParams;
  const r = await searchChats(actor, { filter: sp.show, q: sp.q, page: Number(sp.page) || 1 });
  const link = (show: string) =>
    `/admin/messages?${new URLSearchParams({ show, ...(sp.q ? { q: sp.q } : {}) })}`;
  return (
    <>
      <PageHeader title={t("adminTitle")} description={t("adminSubtitle", { n: r.waiting })} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <ChoiceTabs
          label={t("show")}
          items={SUPPORT_FILTERS.map((f) => ({
            href: link(f),
            label: t(`f_${f}`),
            current: r.filter === f,
          }))}
        />
        <form className="flex min-w-64 flex-1 gap-2 sm:justify-end">
          <input type="hidden" name="show" value={r.filter} />
          <SearchInput
            name="q"
            defaultValue={sp.q ?? ""}
            aria-label={t("search")}
            placeholder={t("search")}
            className="sm:max-w-xs"
          />
          <Button variant="outline">{t("find")}</Button>
        </form>
      </div>
      {r.rows.length ? (
        <ul className="bg-card divide-y overflow-hidden rounded-xl border">
          {r.rows.map((c) => {
            const last = c.messages[0];
            const role = c.user
              ? (c.user.memberships[0]?.role ?? (c.user.farmer ? "FARMER" : "CUSTOMER"))
              : null;
            const contact = c.user ? c.user.phone : (c.guestContact ?? "");
            return (
              <li key={c.id}>
                <Link
                  href={`/admin/messages/${c.id}`}
                  className="hover:bg-secondary/50 flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 py-4"
                >
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className={cn("block truncate", c.waiting && "font-bold")}>
                      {c.user ? (c.user.name ?? formatSlPhone(contact)) : c.guestName}
                      <span className="text-muted-foreground font-normal">
                        {" "}
                        · {role ? roles(role) : t("visitor")}
                      </span>
                    </span>
                    <span className="text-muted-foreground block truncate text-sm">
                      {last?.fromAdmin ? "SaloneFarm: " : ""}
                      {last?.body}
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1">
                    <time className="text-muted-foreground text-xs">
                      {formatDateTime(c.lastMessageAt)}
                    </time>
                    <StatusBadge
                      tone={c.waiting ? "warning" : c.status === "CLOSED" ? "muted" : "success"}
                    >
                      {t(
                        c.waiting ? "s_waiting" : c.status === "CLOSED" ? "s_closed" : "s_answered",
                      )}
                    </StatusBadge>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={InboxIcon}
          title={r.filter === "waiting" && !sp.q ? t("nobodyWaits") : t("nothingFound")}
        />
      )}
      {r.pages > 1 ? (
        <Pagination
          page={r.page}
          pages={r.pages}
          total={r.total}
          searchParams={sp}
          basePath="/admin/messages"
        />
      ) : null}
    </>
  );
}
