import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LayoutDashboardIcon } from "lucide-react";
import { ROLE_HOME } from "@agrilink/validation/permissions";
import { Button } from "@agrilink/ui/components/button";
import { cn } from "@agrilink/ui/lib/utils";
import { BrandMark } from "@/components/shell/brand-mark";
import { LanguageSwitcher } from "@/components/shell/language-switcher";
import { getMarketUser } from "@/server/market/actor";
import { SiteLinks, SiteMenu } from "./site-nav";

/** Every public header, footer and page body lines up on this column (the market uses it too). */
export const SITE_WIDTH = "mx-auto w-full max-w-6xl px-4 sm:px-6";

/** Header of the public pages. `dark` = on the indigo band of the home page. */
export async function SiteHeader({ dark = false }: { dark?: boolean }) {
  const [t, user] = await Promise.all([getTranslations("site"), getMarketUser()]);
  const links = [
    { href: "/market", label: t("market") },
    { href: "/services", label: t("services") },
    { href: "/how-it-works", label: t("how") },
    { href: "/fund", label: t("fund") },
    { href: "/about", label: t("about") },
    { href: "/faqs", label: t("faqs") },
    { href: "/contact", label: t("contact") },
  ];
  const onDark = dark && "text-white hover:bg-white/10 hover:text-white";
  return (
    <header className={cn(!dark && "bg-card border-b")}>
      <div className={cn(SITE_WIDTH, "flex h-16 items-center gap-2 lg:h-[72px]")}>
        <Link
          href="/"
          aria-label={t("home")}
          className="font-display flex shrink-0 items-center gap-2 text-base font-bold sm:gap-2.5 sm:text-lg"
        >
          <BrandMark className={cn("size-9", dark && "rounded-[10px] ring-1 ring-white/15")} />
          SaloneFarm
        </Link>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <SiteLinks items={links} label={t("menu")} />
          <LanguageSwitcher
            short
            className={cn(
              "w-auto",
              dark &&
                "border-white/20 bg-white/10 text-white [&_svg]:text-white! [&_svg]:opacity-100",
            )}
          />
          <Button asChild size="sm" variant={dark ? "ghost" : "default"} className={cn(onDark)}>
            {user ? (
              <Link href={ROLE_HOME[user.role]} aria-label={t("workspace")}>
                <LayoutDashboardIcon className="sm:hidden" aria-hidden />
                <span className="max-sm:hidden">{t("workspace")}</span>
              </Link>
            ) : (
              <Link href="/login">{t("signIn")}</Link>
            )}
          </Button>
          <SiteMenu items={links} label={t("menu")} className={cn(onDark)} />
        </div>
      </div>
    </header>
  );
}
