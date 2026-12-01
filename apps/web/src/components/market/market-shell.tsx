import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ShoppingBasketIcon, StoreIcon } from "lucide-react";
import { ROLE_HOME } from "@agrilink/validation/permissions";
import { PhonePanel } from "@/components/demo/phone-panel";
import { BrandMark } from "@/components/shell/brand-mark";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { isDemoMode } from "@/server/demo/flags";
import { getMarketUser, currentCartOwner } from "@/server/market/actor";
import { cartCount } from "@/server/market/cart";
import { listCategories } from "@/server/market/catalogue";
import { CategoryIcon } from "./category-icon";
import { AccountMenu, MarketSearch, MarketTabs } from "./market-shell-client";

/**
 * AgriLink Market chrome (module 14 §9): its own header, category strip, footer and, on phones,
 * its own bottom tabs. It never uses the portal side panel, so shopping doesn't feel like a back office.
 */
export async function MarketShell({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("market");
  const [user, owner, categories] = await Promise.all([
    getMarketUser(),
    currentCartOwner(),
    listCategories(),
  ]);
  const count = await cartCount(owner);
  const inputs = categories.filter((c) => c.kind === "INPUT");
  const produce = categories.filter((c) => c.kind === "PRODUCE");
  const portal = user && user.role !== "CUSTOMER" ? ROLE_HOME[user.role] : null;
  const searchCats = categories.map((c) => ({ slug: c.slug, label: t(`cat.${c.nameKey}`) }));

  return (
    <div className="bg-background flex min-h-dvh flex-col">
      <a
        href="#market-main"
        className="focus:bg-card sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:px-3 focus:py-2"
      >
        {t("skip")}
      </a>

      {/* Utility strip (desktop): scrolls away; the main bar below stays. */}
      <div className="text-slate hidden border-b text-sm lg:block">
        <div className="mx-auto flex h-9 max-w-6xl items-center justify-between px-6">
          <nav className="flex items-center gap-5" aria-label={t("utilityNav")}>
            <Link href="/market/sell" className="hover:text-ink inline-flex items-center gap-1.5">
              <StoreIcon className="size-4" aria-hidden /> {t("sellOnAgriLink")}
            </Link>
            <span>{t("paidBy")}</span>
          </nav>
          <div className="flex items-center gap-3">
            <Link href="/login" className="hover:text-ink">
              {t("staffSignIn")}
            </Link>
            <LanguageSwitcher className="h-7 w-auto border-0 bg-transparent shadow-none" />
          </div>
        </div>
      </div>

      <header className="bg-card sticky top-0 z-30 border-b">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 lg:h-[72px] lg:gap-6 lg:px-6 lg:py-0">
          <Link
            href="/"
            className="font-display text-ink flex shrink-0 items-center gap-2 text-lg font-bold"
            aria-label={t("homeLabel")}
          >
            <BrandMark className="size-9" />
            <span className="hidden sm:inline">AgriLink</span>
            <span className="bg-gold text-ink rounded-full px-2.5 py-0.5 text-sm leading-6">
              {t("market")}
            </span>
          </Link>
          <div className="hidden flex-1 lg:block">
            <Suspense>
              <MarketSearch categories={searchCats} />
            </Suspense>
          </div>
          <div className="ml-auto flex items-center gap-1 lg:gap-2">
            <LanguageSwitcher className="w-auto lg:hidden" />
            <AccountMenu
              user={user ? { name: user.name ?? user.phone, phone: user.phone } : null}
              portal={portal}
            />
            <Link
              href="/market/cart"
              className="text-ink hover:bg-secondary relative inline-flex min-h-12 items-center gap-2 rounded-xl px-3 font-semibold"
              aria-label={t("cartWithCount", { count })}
            >
              <ShoppingBasketIcon className="size-6" aria-hidden />
              <span className="hidden lg:inline">{t("cart")}</span>
              {count > 0 ? (
                <span className="bg-primary text-primary-foreground absolute top-1 left-7 grid min-w-5 place-items-center rounded-full px-1 text-xs leading-5 font-bold tabular-nums lg:static">
                  {count}
                </span>
              ) : null}
            </Link>
          </div>
        </div>
        <div className="px-4 pb-3 lg:hidden">
          <Suspense>
            <MarketSearch categories={searchCats} compact />
          </Suspense>
        </div>
        <nav aria-label={t("categories")} className="border-t">
          <ul className="mx-auto flex max-w-6xl [scrollbar-width:none] items-center gap-1 overflow-x-auto px-2 py-1.5 text-sm lg:px-4">
            {inputs.map((c) => (
              <CategoryLink key={c.id} slug={c.slug} icon={c.icon} label={t(`cat.${c.nameKey}`)} />
            ))}
            <li aria-hidden className="bg-border mx-2 h-6 w-px shrink-0" />
            {produce.map((c) => (
              <CategoryLink key={c.id} slug={c.slug} icon={c.icon} label={t(`cat.${c.nameKey}`)} />
            ))}
          </ul>
        </nav>
      </header>

      <main
        id="market-main"
        className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-28 lg:px-6 lg:pt-8 lg:pb-16"
      >
        {children}
      </main>

      <footer className="bg-indigo gara mb-16 text-white lg:mb-0">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3 lg:px-6">
          <div className="space-y-3">
            <p className="font-display text-lg font-bold">{t("footShop")}</p>
            <ul className="space-y-2 text-sm text-white/75">
              {categories.slice(0, 6).map((c) => (
                <li key={c.id}>
                  <Link href={`/market/c/${c.slug}`} className="hover:text-white">
                    {t(`cat.${c.nameKey}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-3">
            <p className="font-display text-lg font-bold">{t("footSell")}</p>
            <ul className="space-y-2 text-sm text-white/75">
              <li>
                <Link href="/market/sell" className="hover:text-white">
                  {t("openShop")}
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white">
                  {t("sellerSignIn")}
                </Link>
              </li>
            </ul>
          </div>
          <div className="space-y-3">
            <p className="font-display text-lg font-bold">AgriLink Salone</p>
            <ul className="space-y-2 text-sm text-white/75">
              <li>
                <Link href="/" className="hover:text-white">
                  {t("aboutAgriLink")}
                </Link>
              </li>
              <li>
                <Link href="/market/orders" className="hover:text-white">
                  {t("myOrders")}
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <p className="border-t border-white/10 px-4 py-4 text-center text-sm text-white/70">
          {t("paidByLong")}
        </p>
      </footer>

      <MarketTabs count={count} signedIn={!!user} />
      {isDemoMode() ? <PhonePanel /> : null}
    </div>
  );
}

function CategoryLink({ slug, icon, label }: { slug: string; icon: string; label: string }) {
  return (
    <li className="shrink-0">
      <Link
        href={`/market/c/${slug}`}
        className="text-slate hover:bg-secondary hover:text-ink inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 whitespace-nowrap"
      >
        <CategoryIcon name={icon} className="size-4" />
        {label}
      </Link>
    </li>
  );
}
