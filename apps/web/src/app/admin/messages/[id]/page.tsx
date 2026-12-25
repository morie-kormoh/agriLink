import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Field, PageHeader } from "@agrilink/ui/components/blocks";
import { formatSlPhone } from "@agrilink/validation";
import { Chat } from "@/components/support/chat";
import { ChatStatusButton } from "@/components/support/chat-status";
import { formatDateTime } from "@/lib/format";
import { requirePortal } from "@/server/auth/actor";
import { AppError } from "@/server/errors";
import { chatForAdmin } from "@/server/support/service";

export default async function AdminChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requirePortal("/admin");
  const { id } = await params;
  const { thread, chat } = await chatForAdmin(actor, id).catch((e: unknown) => {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const t = await getTranslations("support");
  const roles = await getTranslations("roles");
  const u = thread.user;
  const contact = u ? u.phone : (thread.guestContact ?? "");
  const mail = contact.includes("@");
  return (
    <>
      <Link href="/admin/messages" className="text-primary mb-3 inline-block text-sm underline">
        {t("back")}
      </Link>
      <PageHeader
        title={u ? (u.name ?? formatSlPhone(u.phone)) : (thread.guestName ?? t("visitor"))}
        actions={<ChatStatusButton id={id} closed={chat.status === "CLOSED"} />}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <Chat initial={chat} threadId={id} />
        <dl className="bg-card space-y-4 rounded-xl border p-5">
          <Field label={mail ? t("emailLabel") : t("phoneLabel")}>
            <a href={mail ? `mailto:${contact}` : `tel:${contact}`} className="break-all underline">
              {mail ? contact : formatSlPhone(contact)}
            </a>
          </Field>
          <Field label={t("who")}>
            {u ? (
              <>
                {u.memberships.map((m, i) => (
                  <span key={i} className="block">
                    {roles(m.role)} · {m.org.name}
                  </span>
                ))}
                {u.farmer ? (
                  <Link href={`/admin/farmers/${u.farmer.id}`} className="block underline">
                    {roles("FARMER")} · {u.farmer.agrilinkId}
                  </Link>
                ) : null}
                {!u.memberships.length && !u.farmer ? roles("CUSTOMER") : null}
              </>
            ) : (
              t("visitorNote")
            )}
          </Field>
          <Field label={t("firstMessage")}>{formatDateTime(thread.createdAt)}</Field>
          {mail ? <p className="text-muted-foreground text-sm">{t("mailNote")}</p> : null}
        </dl>
      </div>
    </>
  );
}
