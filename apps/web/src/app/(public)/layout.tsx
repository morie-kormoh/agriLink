import Link from "next/link";
import { MessageSquareTextIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { renderTemplate } from "@agrilink/i18n";
import { SplitRibbon } from "@agrilink/ui/components/split-ribbon";
import { BrandMark } from "@/components/shell/brand-mark";
import { LanguageSwitcher } from "@/components/shell/language-switcher";

/** The SMS Aminata gets for the payment in the ribbon: same amounts, real template. */
const RECEIPT = {
  org: "Bombali Rice Farmers Co-op",
  net: "Le 4,000",
  qty: "1,000kg",
  crop: { en: "Rice", kri: "Rɛs" },
  breakdown: {
    en: "Savings Le 600, Co-op dues Le 80, You Le 3,320",
    kri: "Sev Le 600, Ko-op dyuz Le 80, Yu Le 3,320",
  },
  ref: "PAY-000123",
};

/** Sign-in, invite and context picker (docs/ui §6.7): indigo side panel with the gara motif on desktop. */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  return (
    <div className="flex min-h-dvh">
      <aside className="bg-indigo gara sticky top-0 hidden h-dvh w-1/2 shrink-0 flex-col justify-between gap-8 self-start overflow-y-auto p-10 text-white lg:flex">
        <Link
          href="/"
          className="font-display mx-auto flex w-full max-w-md items-center gap-2.5 text-lg font-bold"
        >
          <BrandMark className="size-9 rounded-[10px] ring-1 ring-white/15" />
          SaloneFarm
        </Link>
        <div className="mx-auto w-full max-w-md space-y-8">
          <h2 className="font-display text-5xl leading-[1.05] font-extrabold">
            {t("login.panelTitle")}
          </h2>
          <div className="rounded-2xl bg-white/8 p-5 ring-1 ring-white/12 [&_.text-muted-foreground]:text-white/70">
            <SplitRibbon
              size="md"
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
          <figure className="space-y-3">
            <figcaption className="flex items-center gap-2 text-sm text-white/70">
              <MessageSquareTextIcon className="size-4 shrink-0" aria-hidden />
              {t("landing.how4")}
            </figcaption>
            <p className="max-w-sm rounded-2xl rounded-tl-sm bg-white p-4 text-sm leading-relaxed text-neutral-900">
              {renderTemplate("payment.receipt", locale, RECEIPT)}
            </p>
          </figure>
        </div>
        <p className="mx-auto w-full max-w-md text-sm text-white/60">
          Sierra Leone FinTech Innovation Challenge 2026
        </p>
      </aside>

      <div className="bg-background flex min-h-dvh min-w-0 flex-1 flex-col">
        <header className="mx-auto flex w-full max-w-md items-center justify-between p-4">
          <Link href="/" className="font-display flex items-center gap-2 font-bold lg:invisible">
            <BrandMark className="size-8" />
            SaloneFarm
          </Link>
          <LanguageSwitcher className="w-auto" />
        </header>
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center p-4 pb-16">
          {children}
        </main>
        <footer className="text-muted-foreground mx-auto w-full max-w-md px-4 pb-6 text-center text-sm">
          <nav
            aria-label={t("site.menu")}
            className="flex flex-wrap justify-center gap-x-5 gap-y-2"
          >
            <Link href="/about" className="hover:underline">
              {t("site.about")}
            </Link>
            <Link href="/faqs" className="hover:underline">
              {t("site.faqs")}
            </Link>
            <Link href="/contact" className="hover:underline">
              {t("site.contact")}
            </Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}
