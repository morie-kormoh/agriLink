import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { Chat } from "@/components/support/chat";
import { getSessionUser } from "@/server/auth/actor";
import { myChat } from "@/server/support/service";

export async function generateMetadata() {
  const t = await getTranslations("support");
  return { title: t("title") };
}

export default async function MessagesPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login?next=/messages");
  const t = await getTranslations("support");
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <Chat initial={await myChat({ userId: su.user.id })} />
    </>
  );
}
