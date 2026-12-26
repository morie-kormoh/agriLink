import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ShoppingBasketIcon, StoreIcon } from "lucide-react";
import { ROLE_HOME } from "@agrilink/validation/permissions";
import { PhonePanel } from "@/components/demo/phone-panel";
import { BrandMark } from "@/components/shell/brand-mark";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { SiteFooter } from "@/components/site/site-footer";
import { SITE_WIDTH } from "@/components/site/site-header";
import { isDemoMode } from "@/server/demo/flags";
import { getMarketUser, currentCartOwner } from "@/server/market/actor";
import { cartCount } from "@/server/market/cart";
import { listCategories, listDistricts } from "@/server/market/catalogue";
import { CategoryIcon } from "./category-icon";
import { CategoryMenu } from "./category-menu";
import { DISTRICT_COOKIE } from "./district-cookie";
import { DistrictPicker } from "./district-picker";
import { AccountMenu, CategoryLinks, MarketSearch, MarketTabs } from "./market-shell-client";

/**
 * SaloneFarm Market chrome (module 14 §9): its own header, category bar, footer and, on phones,
 * its own bottom tabs. It never uses the portal side panel, so shopping doesn't feel like a back office.
 */
export async function MarketShell({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("market");
  const [user, owner, categories, districts, jar] = await Promise.all([
    getMarketUser(),
    currentCartOwner(),
    listCategories(),
    listDistricts(),
    cookies(),
  ]);
  const count = await cartCount(owner);
  const district = jar.get(DISTRICT_COOKIE)?.value || null;
  const portal = user && user.role !== "CUSTOMER" ? ROLE_HOME[user.role] : null;
  const cats = categories.map((c) => ({
    slug: c.slug,
    kind: c.kind,
    count: c.count,
    label: t(`cat.${c.nameKey}`),
    icon: <CategoryIcon name={c.icon} className="size-5" />,
  }));
  const link = ({ slug, label }: (typeof cats)[number]) => ({ slug, label });

  return (
    <div className="bg-background flex min-h-dvh flex-col">
      <a
        href="#market-main"
        className="focus:bg-card sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:px-3 focus:py-2"
      >
        {t("skip")}
      </a>

      {/* Utility strip (desktop): scrolls away; the bars below stay. */}
      <div className="hidden bg-indigo-900 text-sm text-white/80 lg:block">
        <div className={`${SITE_WIDTH} flex h-9 items-center justify-between`}>
          <span>{t("paidBy")}</span>
          <nav className="flex items-center gap-5" aria-label={t("utilityNav")}>
            <Link href="/market/sell" className="inline-flex items-center gap-1.5 hover:text-white">
              <StoreIcon className="size-4" aria-hidden /> {t("sellOnAgriLink")}
            </Link>
            <Link href="/login" className="hover:text-white">
              {t("staffSignIn")}
            </Link>
            <LanguageSwitcher className="h-7 min-h-7 w-auto border-0 bg-transparent text-white shadow-none md:min-h-7 [&_svg]:text-white!" />
          </nav>
        </div>
      </div>

      <header className="sticky top-0 z-30">
        <div className="bg-indigo text-white">
          <div className={`${SITE_WIDTH} flex h-16 items-center gap-2 lg:h-[72px] lg:gap-5`}>
            <Link
              href="/"
              className="font-display flex shrink-0 items-center gap-2 text-lg font-bold"
              aria-label={t("homeLabel")}
            >
              <BrandMark className="size-9 rounded-[10px] ring-1 ring-white/15" />
              <span className="hidden sm:inline">SaloneFarm</span>
              <span className="bg-gold text-ink rounded-full px-2.5 py-0.5 text-sm leading-6">
                {t("market")}
              </span>
            </Link>
            <DistrictPicker districts={districts} value={district} className="hidden lg:flex" />
            <div className="hidden flex-1 lg:block">
              <Suspense>
                <MarketSearch categories={cats.map(link)} />
              </Suspense>
            </div>
            <div className="ml-auto flex items-center gap-0.5 lg:gap-1">
              <LanguageSwitcher
                short
                className="w-auto border-white/25 bg-transparent text-white lg:hidden [&_svg]:text-white!"
              />
              <AccountMenu
                user={user ? { name: user.name ?? user.phone, phone: user.phone } : null}
                portal={portal}
              />
              <Link
                href="/market/cart"
                className="inline-flex min-h-12 items-center gap-2 rounded-xl px-2.5 font-semibold hover:bg-white/10 sm:px-3"
                aria-label={t("cartWithCount", { count })}
              >
                <span className="relative">
                  <ShoppingBasketIcon className="size-7" aria-hidden />
                  <span className="bg-gold text-ink absolute -top-1.5 -right-2 grid min-w-5 place-items-center rounded-full px-1 text-xs leading-5 font-bold tabular-nums">
                    {count}
                  </span>
                </span>
                <span className="hidden pl-1 lg:inline">{t("cart")}</span>
              </Link>
            </div>
          </div>
          <div className="px-4 pb-3 sm:px-6 lg:hidden">
            <Suspense>
              <MarketSearch categories={cats.map(link)} compact />
            </Suspense>
          </div>
        </div>
        <div className="bg-card hidden border-b lg:block">
          <div className={`${SITE_WIDTH} flex h-12 items-center gap-2`}>
            <CategoryMenu categories={cats} />
            <CategoryLinks label={t("categories")} items={cats.filter((c) => c.count).map(link)} />
          </div>
        </div>
      </header>

      {/* Phones: the district sits under the header and scrolls away. */}
      <div className="bg-indigo-900 text-white lg:hidden">
        <DistrictPicker districts={districts} value={district} className="px-4 sm:px-6" inline />
      </div>

      <main id="market-main" className={`${SITE_WIDTH} flex-1 pt-4 pb-12 lg:pt-6 lg:pb-16`}>
        {children}
      </main>

      <SiteFooter note={t("paidByLong")} className="mb-14 lg:mb-0" />

      <MarketTabs count={count} signedIn={!!user} />
      {isDemoMode() ? <PhonePanel /> : null}
    </div>
  );
}
