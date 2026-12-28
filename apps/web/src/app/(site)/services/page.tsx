import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRightIcon, CheckIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { SERVICES } from "@/components/site/services";

export async function generateMetadata() {
  const t = await getTranslations("siteServices");
  return { title: t("title"), description: t("lead") };
}

export default async function ServicesPage() {
  const [t, site] = await Promise.all([getTranslations("siteServices"), getTranslations("site")]);
  return (
    <>
      <h1 className="font-display text-ink text-3xl font-bold sm:text-4xl dark:text-white">
        {t("title")}
      </h1>
      <p className="text-muted-foreground mt-3 max-w-3xl text-xl">{t("lead")}</p>

      <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {SERVICES.map((s) => (
          <article
            key={s.key}
            id={s.key}
            className="bg-card target:border-primary flex scroll-mt-6 flex-col rounded-xl border p-5 sm:p-6"
          >
            <s.icon className="text-indigo size-7 dark:text-white" aria-hidden />
            <h2 className="font-display mt-4 text-xl font-bold">{t(`items.${s.key}.title`)}</h2>
            <p className="mt-2">{t(`items.${s.key}.body`)}</p>
            <ul className="text-muted-foreground mt-4 space-y-2.5 text-sm">
              {(["p1", "p2", "p3"] as const).map((p) => (
                <li key={p} className="flex gap-2.5">
                  <CheckIcon className="text-primary mt-0.5 size-4 shrink-0" aria-hidden />
                  {t(`items.${s.key}.${p}`)}
                </li>
              ))}
            </ul>
            {"href" in s ? (
              <Link
                href={s.href}
                className="text-primary mt-auto inline-flex min-h-10 items-center gap-1.5 pt-4 font-semibold hover:underline"
              >
                {t(s.link)} <ArrowRightIcon className="size-4" aria-hidden />
              </Link>
            ) : null}
          </article>
        ))}
      </div>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-bold">{t("ctaTitle")}</h2>
        <p className="text-muted-foreground mt-2">{t("ctaBody")}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/contact">{site("message")}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/how-it-works">{site("how")}</Link>
          </Button>
        </div>
      </section>
    </>
  );
}
