import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  CheckIcon,
  HandCoinsIcon,
  type LucideIcon,
  ShieldIcon,
  ShoppingBagIcon,
  SmartphoneIcon,
  StoreIcon,
  UsersIcon,
  WheatIcon,
  WifiOffIcon,
  HashIcon,
} from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { SplitRibbon } from "@agrilink/ui/components/split-ribbon";
import { env } from "@/server/env";

export async function generateMetadata() {
  const t = await getTranslations("siteHow");
  return { title: t("title"), description: t("lead") };
}

const JOURNEY = ["join", "agree", "sell", "approve", "split", "receipt", "grow"] as const;

/**
 * What `computeWaterfall` gives for this sale: the loan first, 15% savings of the Le 3,000 left, 2% dues
 * of the whole sale. `amount: null` = nothing to take in this example.
 */
const GROSS = 4000;
const ORDER = [
  { key: "loan", type: "LOAN_REPAYMENT", amount: 1000 },
  { key: "insurance", type: "INSURANCE_PREMIUM", amount: null },
  { key: "savings", type: "SAVINGS", amount: 450 },
  { key: "dues", type: "COOP_DUES", amount: 80 },
  { key: "farmer", type: "FARMER_WALLET", amount: 2470 },
] as const;

const ROLES = [
  { key: "farmer", icon: WheatIcon },
  { key: "coop", icon: UsersIcon },
  { key: "buyer", icon: ShoppingBagIcon },
  { key: "lender", icon: HandCoinsIcon },
  { key: "dealer", icon: StoreIcon },
  { key: "insurer", icon: ShieldIcon },
] as const satisfies { key: string; icon: LucideIcon }[];

const PHONE = [
  { key: "ussd", icon: HashIcon },
  { key: "app", icon: SmartphoneIcon },
  { key: "agent", icon: WifiOffIcon },
] as const satisfies { key: string; icon: LucideIcon }[];

const le = (n: number) => `Le ${n.toLocaleString("en-GB")}`;

export default async function HowItWorksPage() {
  const [t, site, root] = await Promise.all([
    getTranslations("siteHow"),
    getTranslations("site"),
    getTranslations(),
  ]);
  const code = env().USSD_CODE;
  const h2 = "font-display text-2xl font-bold sm:text-3xl";
  return (
    <div className="space-y-14 lg:space-y-20">
      <div>
        <h1 className="font-display text-ink text-3xl font-bold sm:text-4xl dark:text-white">
          {t("title")}
        </h1>
        <p className="text-muted-foreground mt-3 max-w-3xl text-xl">{t("lead")}</p>
      </div>

      <section>
        <h2 className={h2}>{t("journeyTitle")}</h2>
        <ol className="mt-6 max-w-3xl">
          {JOURNEY.map((k, i) => (
            <li
              key={k}
              className="not-last:before:bg-border relative flex gap-5 pb-8 not-last:before:absolute not-last:before:top-10 not-last:before:bottom-0 not-last:before:left-5 not-last:before:w-px last:pb-0"
            >
              <span className="font-display bg-gold text-ink relative flex size-10 shrink-0 items-center justify-center rounded-full text-lg font-bold">
                {i + 1}
              </span>
              <div className="pt-1.5">
                <h3 className="text-lg font-bold">{t(`journey.${k}.title`)}</h3>
                <p className="mt-1 leading-relaxed">{t(`journey.${k}.body`, { code })}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2 className={h2}>{t("exampleTitle")}</h2>
        <p className="text-muted-foreground mt-2 max-w-3xl">
          {t("exampleLead", { gross: le(GROSS), loan: le(1000) })}
        </p>
        <div className="bg-card mt-6 rounded-xl border p-5 sm:p-8">
          <SplitRibbon
            size="lg"
            grossLe={GROSS}
            showLegend={false}
            splits={ORDER.flatMap((o) => (o.amount ? [{ type: o.type, amountLe: o.amount }] : []))}
            labels={{
              LOAN_REPAYMENT: root("splitShort.LOAN_REPAYMENT"),
              SAVINGS: root("splitShort.SAVINGS"),
              COOP_DUES: root("splitShort.COOP_DUES"),
            }}
            farmerLabel="Aminata"
          />
          <h3 className="mt-8 font-bold">{t("orderTitle")}</h3>
          <ol className="mt-2 divide-y">
            {ORDER.map((o) => (
              <li
                key={o.key}
                className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 py-3 sm:grid-cols-[10rem_1fr_auto]"
              >
                <span className="font-semibold">{t(`order.${o.key}.title`)}</span>
                <span className="text-muted-foreground max-sm:order-last max-sm:col-span-2">
                  {t(`order.${o.key}.body`)}
                </span>
                <span className="text-right font-semibold tabular-nums">{le(o.amount ?? 0)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section>
        <h2 className={h2}>{t("rolesTitle")}</h2>
        <p className="text-muted-foreground mt-2">{t("rolesLead")}</p>
        <ul className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {ROLES.map((r) => (
            <li key={r.key} className="bg-card rounded-xl border p-5 sm:p-6">
              <h3 className="flex items-center gap-3 text-lg font-bold">
                <r.icon className="text-indigo size-6 dark:text-white" aria-hidden />
                {t(`roles.${r.key}.title`)}
              </h3>
              <ol className="marker:text-muted-foreground mt-4 list-decimal space-y-2 pl-5 marker:font-semibold">
                {(["s1", "s2", "s3"] as const).map((s) => (
                  <li key={s} className="pl-1">
                    {t(`roles.${r.key}.${s}`)}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-14 lg:grid-cols-2 lg:gap-12">
        <section>
          <h2 className={h2}>{t("phoneTitle")}</h2>
          <ul className="mt-6 space-y-5">
            {PHONE.map((p) => (
              <li key={p.key} className="flex gap-4">
                <p.icon
                  className="text-indigo mt-0.5 size-6 shrink-0 dark:text-white"
                  aria-hidden
                />
                <div>
                  <h3 className="font-bold">{t(`phone.${p.key}.title`)}</h3>
                  <p className="mt-0.5">{t(`phone.${p.key}.body`, { code })}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2 className={h2}>{t("safeTitle")}</h2>
          <ul className="mt-6 space-y-4">
            {(["s1", "s2", "s3", "s4"] as const).map((s) => (
              <li key={s} className="flex gap-3">
                <CheckIcon className="text-primary mt-0.5 size-5 shrink-0" aria-hidden />
                {t(`safe.${s}`)}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="bg-gold text-ink rounded-xl p-6 sm:p-8">
        <h2 className="text-xl font-bold sm:text-2xl">{t("ctaTitle")}</h2>
        <p className="mt-1">{t("ctaBody")}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button asChild size="lg" variant="brand">
            <Link href="/login">{root("landing.tryDemo")}</Link>
          </Button>
          <Button
            asChild
            size="lg"
            variant="outline"
            className="border-ink/40 text-ink hover:text-ink bg-transparent hover:bg-black/5"
          >
            <Link href="/faqs">{site("faqsLong")}</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
