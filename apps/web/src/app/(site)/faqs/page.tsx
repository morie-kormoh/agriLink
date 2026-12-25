import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronDownIcon, CircleHelpIcon } from "lucide-react";
import { EmptyState } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { RichText } from "@/components/site/rich-text";
import { publicFaqs } from "@/server/site/content";

export async function generateMetadata() {
  const t = await getTranslations("site");
  return { title: t("faqsLong"), description: t("faqsLead") };
}

export default async function FaqsPage() {
  const [t, groups] = await Promise.all([
    getTranslations("site"),
    getLocale().then((l) => publicFaqs(l)),
  ]);
  return (
    <>
      <h1 className="font-display text-ink text-3xl font-bold sm:text-4xl dark:text-white">
        {t("faqsLong")}
      </h1>
      <p className="text-muted-foreground mt-2 text-lg">{t("faqsLead")}</p>
      {groups.length ? (
        <div className="mt-8 grid gap-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <nav aria-label={t("faqTopics")}>
            <ul className="flex flex-wrap gap-2 lg:sticky lg:top-6 lg:flex-col">
              {groups.map((g) => (
                <li key={g.category}>
                  <a
                    href={`#${g.category.toLowerCase()}`}
                    className="bg-card hover:border-primary inline-flex min-h-10 items-center rounded-lg border px-3 text-sm font-semibold lg:w-full"
                  >
                    {t(`cat.${g.category}`)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="space-y-10">
            {groups.map((g) => (
              <section key={g.category} id={g.category.toLowerCase()} className="scroll-mt-6">
                <h2 className="font-display mb-3 text-2xl font-bold">{t(`cat.${g.category}`)}</h2>
                <div className="bg-card divide-y rounded-xl border">
                  {g.items.map((f) => (
                    <details key={f.id} className="group">
                      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                        {f.question}
                        <ChevronDownIcon
                          aria-hidden
                          className="text-muted-foreground size-5 shrink-0 transition-transform group-open:rotate-180"
                        />
                      </summary>
                      <div className="text-muted-foreground px-5 pb-5 [&>div]:text-base">
                        <RichText text={f.answer} />
                      </div>
                    </details>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      ) : (
        <EmptyState className="mt-8" icon={CircleHelpIcon} title={t("noFaqs")} />
      )}
      <div className="bg-card mt-10 flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5">
        <p className="font-semibold">{t("noAnswer")}</p>
        <Button asChild>
          <Link href="/contact">{t("message")}</Link>
        </Button>
      </div>
    </>
  );
}
