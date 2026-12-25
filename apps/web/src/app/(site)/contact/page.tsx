import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ContactDetailsList } from "@/components/site/site-footer";
import { Chat } from "@/components/support/chat";
import { currentPerson } from "@/server/support/person";
import { myChat } from "@/server/support/service";

export async function generateMetadata() {
  const t = await getTranslations("site");
  return { title: t("contactTitle"), description: t("contactLead") };
}

export default async function ContactPage() {
  const [t, person] = await Promise.all([getTranslations("site"), currentPerson()]);
  const chat = person ? await myChat(person) : null;
  return (
    <>
      <h1 className="font-display text-ink text-3xl font-bold sm:text-4xl dark:text-white">
        {t("contactTitle")}
      </h1>
      <p className="text-muted-foreground mt-2 text-lg">{t("contactLead")}</p>
      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section id="chat" aria-labelledby="chat-title" className="scroll-mt-6">
          <h2 id="chat-title" className="font-display mb-3 text-2xl font-bold">
            {t("message")}
          </h2>
          <Chat initial={chat} guest={!person || !("userId" in person)} />
        </section>
        <aside className="space-y-6">
          <ContactDetailsList className="bg-card space-y-4 rounded-xl border p-5 text-base" />
          <div className="bg-card space-y-2 rounded-xl border p-5">
            <p className="font-semibold">{t("faqHint")}</p>
            <Link href="/faqs" className="text-primary font-semibold underline">
              {t("faqsLong")}
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}
