import { getTranslations } from "next-intl/server";
import { BellIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@agrilink/ui/components/blocks";
import { MarkAllRead, MessageRow } from "@/components/notifications/inbox-client";
import { Pagination } from "@/components/pagination";
import { formatDateTime } from "@/lib/format";
import { getCurrentUser } from "@/server/auth/actor";
import { listMyNotifications } from "@/server/notify/service";

export async function generateMetadata() {
  const t = await getTranslations("notifications");
  return { title: t("title") };
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { user } = await getCurrentUser();
  const t = await getTranslations("notifications");
  const sp = await searchParams;
  const r = await listMyNotifications(user.id, { page: Number(sp.page) || 1 });
  return (
    <>
      <PageHeader title={t("title")} actions={r.unread ? <MarkAllRead /> : undefined} />
      {r.items.length ? (
        <>
          <ul className="bg-card divide-y overflow-hidden rounded-xl border">
            {r.items.map((n) => (
              <li key={n.id}>
                <MessageRow
                  id={n.id}
                  body={n.body}
                  time={formatDateTime(n.createdAt)}
                  href={n.href}
                  unread={!n.readAt}
                />
              </li>
            ))}
          </ul>
          {r.pages > 1 ? (
            <Pagination
              page={r.page}
              pages={r.pages}
              total={r.total}
              searchParams={sp}
              basePath="/notifications"
            />
          ) : null}
        </>
      ) : (
        <EmptyState icon={BellIcon} title={t("empty")} description={t("emptyHint")} />
      )}
    </>
  );
}
