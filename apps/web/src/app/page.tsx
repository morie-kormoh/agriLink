import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRightIcon, HandCoinsIcon, StoreIcon, UsersIcon, WheatIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { SplitRibbon } from "@agrilink/ui/components/split-ribbon";
import { cn } from "@agrilink/ui/lib/utils";
import { Shelf } from "@/components/market/shelf";
import { SERVICES } from "@/components/site/services";
import { SiteFooter } from "@/components/site/site-footer";
import { SITE_WIDTH, SiteHeader } from "@/components/site/site-header";
import { VisionMission } from "@/components/site/vision-mission";
import { marketPreview } from "@/server/market/catalogue";
import { getAbout } from "@/server/site/content";
import { DEFAULT_ABOUT } from "@/server/site/defaults";

/**
 * Landing page (docs/ui §6.6). The hero is the product itself: a real-looking payment splitting into
 * its parts, played once on load.
 */
export default async function LandingPage() {
  const [t, locale, texts, market] = await Promise.all([
    getTranslations(),
    getLocale(),
    getAbout().catch((err: unknown) => {
      console.error("home: about text failed", err);
      return DEFAULT_ABOUT;
    }),
    // The page still has to open when the shop can't be read.
    marketPreview().catch((err: unknown) => {
      console.error("home: market preview failed", err);
      return null;
    }),
  ]);
  const about = texts[locale === "kri" ? "kri" : "en"];
  const steps = [
    t("landing.how1"),
    t("landing.how2"),
    t("landing.how3"),
    t("landing.how4"),
    t("landing.how5"),
  ];
  const who = [
    { icon: WheatIcon, title: t("landing.whoFarmer"), body: t("landing.whoFarmerBody") },
    { icon: UsersIcon, title: t("landing.whoCoop"), body: t("landing.whoCoopBody") },
    { icon: HandCoinsIcon, title: t("landing.whoLender"), body: t("landing.whoLenderBody") },
    { icon: StoreIcon, title: t("landing.whoDealer"), body: t("landing.whoDealerBody") },
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      <section className="bg-indigo gara text-white">
        <SiteHeader dark />

        <div
          className={cn(
            SITE_WIDTH,
            "grid items-center gap-10 pt-8 pb-14 lg:grid-cols-[1.1fr_1fr] lg:pt-14 lg:pb-20",
          )}
        >
          <div className="space-y-6">
            <h1 className="font-display text-[2.5rem] leading-[1.05] font-extrabold tracking-tight text-balance sm:text-6xl">
              {t("landing.title")}
            </h1>
            <p className="max-w-xl text-lg text-white/80">{t("landing.lead")}</p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg" variant="accent">
                <Link href="/login">{t("landing.tryDemo")}</Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white"
              >
                <Link href="/market">{t("landing.shopMarket")}</Link>
              </Button>
            </div>
          </div>

          {/* The split moment */}
          <div className="text-foreground rounded-[var(--radius-money)] bg-white p-6 shadow-[0_24px_60px_rgb(0_0_0/0.35)] dark:bg-[#181c3a]">
            <p className="text-muted-foreground text-sm">{t("landing.heroCaption")}</p>
            <p className="font-display text-ink mt-2 mb-5 text-5xl font-bold tabular-nums dark:text-white">
              <span className="mr-1 align-[0.35em] text-[0.45em] font-semibold">Le</span>4,000
            </p>
            <SplitRibbon
              animate
              size="lg"
              grossLe={4000}
              splits={[
                { type: "SAVINGS", amountLe: 600 },
                { type: "COOP_DUES", amountLe: 80 },
                { type: "FARMER_WALLET", amountLe: 3320 },
              ]}
              labels={{ SAVINGS: t("splitShort.SAVINGS"), COOP_DUES: t("splitShort.COOP_DUES") }}
              farmerLabel={t("home.to", { name: "Aminata" })}
            />
          </div>
        </div>
      </section>

      <main className="flex-1">
        {market?.length ? (
          <section className={cn(SITE_WIDTH, "py-12 lg:py-16")}>
            <Shelf
              large
              title={t("landing.marketTitle")}
              body={t("landing.marketBody")}
              items={market}
            />
            <Button asChild size="lg" className="mt-6 max-sm:w-full">
              <Link href="/market">
                {t("landing.marketAll")} <ArrowRightIcon />
              </Link>
            </Button>
          </section>
        ) : null}

        <section className={cn(market?.length && "border-t")}>
          <div className={cn(SITE_WIDTH, "py-12 lg:py-16")}>
            <h2 className="text-3xl font-bold">{t("siteServices.homeTitle")}</h2>
            <p className="text-muted-foreground mt-2">{t("siteServices.homeLead")}</p>
            <ul className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
              {SERVICES.map(({ key, icon: Icon }) => (
                <li key={key}>
                  <Link href={`/services#${key}`} className="group flex gap-4">
                    <Icon
                      className="text-indigo mt-0.5 size-6 shrink-0 dark:text-white"
                      aria-hidden
                    />
                    <span>
                      <span className="font-display block text-lg font-bold group-hover:underline">
                        {t(`siteServices.items.${key}.title`)}
                      </span>
                      <span className="text-muted-foreground mt-1 block text-sm">
                        {t(`siteServices.items.${key}.body`)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Button asChild variant="outline" size="lg" className="mt-8 max-sm:w-full">
              <Link href="/services">
                {t("siteServices.seeAll")} <ArrowRightIcon />
              </Link>
            </Button>
          </div>
        </section>

        <section className="bg-card border-y">
          <div className={cn(SITE_WIDTH, "py-12 lg:py-16")}>
            <h2 className="text-3xl font-bold">{t("landing.howTitle")}</h2>
            <p className="text-muted-foreground mt-2">{t("landing.howLead")}</p>
            <ol className="mt-8 grid md:grid-cols-5">
              {steps.map((s, i) => (
                <li
                  key={i}
                  className="before:bg-border relative flex gap-4 pb-6 not-last:before:absolute not-last:before:top-10 not-last:before:bottom-0 not-last:before:left-5 not-last:before:w-px last:pb-0 md:block md:pr-6 md:pb-0 md:not-last:before:top-5 md:not-last:before:right-0 md:not-last:before:bottom-auto md:not-last:before:left-10 md:not-last:before:h-px md:not-last:before:w-auto"
                >
                  <span className="font-display bg-gold text-ink relative flex size-10 shrink-0 items-center justify-center rounded-full text-lg font-bold">
                    {i + 1}
                  </span>
                  <p className="leading-snug max-md:pt-2 md:mt-4">{s}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-b">
          <div className={cn(SITE_WIDTH, "py-12 lg:py-16")}>
            <VisionMission vision={about.vision} mission={about.mission} large />
            <Button asChild variant="outline" size="lg" className="mt-8 max-sm:w-full">
              <Link href="/about">
                {t("siteVision.more")} <ArrowRightIcon />
              </Link>
            </Button>
          </div>
        </section>

        <section className={cn(SITE_WIDTH, "py-12 lg:py-16")}>
          <h2 className="text-3xl font-bold">{t("landing.whoTitle")}</h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {who.map((w) => (
              <li key={w.title} className="bg-card rounded-xl border p-5">
                <w.icon className="text-indigo size-7 dark:text-white" aria-hidden />
                <h3 className="mt-4 text-lg font-bold">{w.title}</h3>
                <p className="text-muted-foreground mt-1 text-sm">{w.body}</p>
              </li>
            ))}
          </ul>
          <div className="bg-gold text-ink mt-10 flex flex-wrap items-center justify-between gap-4 rounded-xl p-6 sm:px-8">
            <div>
              <h2 className="text-xl font-bold sm:text-2xl">{t("landing.ctaTitle")}</h2>
              <p className="mt-1">{t("landing.ctaBody")}</p>
            </div>
            <Button asChild size="lg" variant="brand" className="max-sm:w-full">
              <Link href="/login">{t("landing.tryDemo")}</Link>
            </Button>
          </div>
        </section>
      </main>

      <SiteFooter note={t("landing.foot")} />
    </div>
  );
}
