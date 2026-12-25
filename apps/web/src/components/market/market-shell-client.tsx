"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  HomeIcon,
  LayoutGridIcon,
  LogInIcon,
  LogOutIcon,
  PackageIcon,
  SearchIcon,
  ShoppingBasketIcon,
  UserIcon,
  BriefcaseIcon,
} from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@agrilink/ui/components/dropdown-menu";
import { marketLogoutAction } from "@/app/actions/market";

/** Search with a category picker (desktop) or a single field (phones). Plain GET form: works without JS. */
export function MarketSearch({
  categories,
  compact = false,
}: {
  categories: { slug: string; label: string }[];
  compact?: boolean;
}) {
  const t = useTranslations("market");
  const params = useSearchParams();
  const pathname = usePathname();
  const current = pathname?.startsWith("/market/c/")
    ? pathname.split("/")[3]
    : params.get("category");
  return (
    <form action="/market/search" role="search" className="flex w-full items-stretch">
      {!compact ? (
        <select
          name="category"
          defaultValue={current ?? ""}
          aria-label={t("searchIn")}
          className="bg-secondary text-ink max-w-36 rounded-l-xl border-r px-3 text-sm"
        >
          <option value="">{t("allCategories")}</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.label}
            </option>
          ))}
        </select>
      ) : null}
      <label className="sr-only" htmlFor={compact ? "q-m" : "q"}>
        {t("searchLabel")}
      </label>
      <input
        id={compact ? "q-m" : "q"}
        name="q"
        type="search"
        defaultValue={params.get("q") ?? ""}
        placeholder={t("searchPlaceholder")}
        className={cn(
          "bg-card text-ink placeholder:text-slate focus-visible:ring-gold min-h-11 w-full min-w-0 px-4 text-base outline-none focus-visible:ring-[3px]",
          compact ? "rounded-l-xl" : "",
        )}
      />
      <button
        type="submit"
        className="bg-gold text-ink inline-flex min-h-11 items-center gap-2 rounded-r-xl px-4 font-semibold transition-[filter] outline-none hover:brightness-95 focus-visible:ring-[3px] focus-visible:ring-white"
      >
        <SearchIcon className="size-5" aria-hidden />
        <span className="sr-only">{t("search")}</span>
      </button>
    </form>
  );
}

export function AccountMenu({
  user,
  portal,
}: {
  user: { name: string; phone: string } | null;
  portal: string | null;
}) {
  const t = useTranslations("market");
  const pathname = usePathname();
  if (!user)
    return (
      <Link
        href={`/market/login?next=${encodeURIComponent(pathname ?? "/market")}`}
        className="inline-flex min-h-12 items-center gap-2 rounded-xl px-2.5 font-semibold hover:bg-white/10 sm:px-3"
      >
        <LogInIcon className="size-5" aria-hidden />
        <span className="hidden sm:inline">{t("signIn")}</span>
      </Link>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="inline-flex min-h-12 items-center gap-2 rounded-xl px-2.5 font-semibold outline-none hover:bg-white/10 focus-visible:ring-[3px] focus-visible:ring-white/60 sm:px-3">
        <UserIcon className="size-5" aria-hidden />
        <span className="hidden max-w-32 truncate lg:inline">{user.name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="space-y-0.5">
          <p className="truncate">{user.name}</p>
          <p className="text-muted-foreground truncate text-xs font-normal">{user.phone}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/market/orders">
            <PackageIcon /> {t("myOrders")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/market/account">
            <UserIcon /> {t("account")}
          </Link>
        </DropdownMenuItem>
        {portal ? (
          <DropdownMenuItem asChild>
            <Link href={portal}>
              <BriefcaseIcon /> {t("myWorkspace")}
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void marketLogoutAction()}>
          <LogOutIcon /> {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Categories with something on sale, in the bar under the search (desktop). */
export function CategoryLinks({
  items,
  label,
}: {
  items: { slug: string; label: string }[];
  label: string;
}) {
  const pathname = usePathname() ?? "";
  return (
    <nav aria-label={label} className="min-w-0 flex-1">
      <ul className="flex [scrollbar-width:none] items-center overflow-x-auto text-sm">
        {items.map((c) => {
          const active = pathname === `/market/c/${c.slug}`;
          return (
            <li key={c.slug} className="shrink-0">
              <Link
                href={`/market/c/${c.slug}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "hover:text-ink inline-flex h-12 items-center border-b-2 px-2.5 whitespace-nowrap",
                  active
                    ? "border-primary text-ink font-semibold"
                    : "text-slate border-transparent",
                )}
              >
                {c.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Phone bottom tabs for the market (not the portal tabs). */
export function MarketTabs({ count, signedIn }: { count: number; signedIn: boolean }) {
  const t = useTranslations("market");
  const pathname = usePathname() ?? "";
  const tabs = [
    { href: "/market", label: t("tabHome"), icon: HomeIcon, active: pathname === "/market" },
    {
      href: "/market/categories",
      label: t("tabCategories"),
      icon: LayoutGridIcon,
      active: pathname.startsWith("/market/categories") || pathname.startsWith("/market/c/"),
    },
    {
      href: "/market/cart",
      label: t("cart"),
      icon: ShoppingBasketIcon,
      active: pathname.startsWith("/market/cart") || pathname.startsWith("/market/checkout"),
      badge: count,
    },
    {
      href: "/market/orders",
      label: t("tabOrders"),
      icon: PackageIcon,
      active: pathname.startsWith("/market/orders"),
    },
    {
      href: signedIn ? "/market/account" : "/market/login",
      label: t("account"),
      icon: UserIcon,
      active: pathname.startsWith("/market/account") || pathname.startsWith("/market/login"),
    },
  ];
  return (
    <nav
      aria-label={t("tabsLabel")}
      className="bg-card fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="grid grid-cols-5">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link
              href={tab.href}
              aria-current={tab.active ? "page" : undefined}
              className={cn(
                "relative flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold",
                tab.active ? "text-primary" : "text-slate",
              )}
            >
              <tab.icon className="size-6" aria-hidden />
              {tab.label}
              {tab.badge ? (
                <span className="bg-primary text-primary-foreground absolute top-1.5 left-[calc(50%+6px)] grid min-w-5 place-items-center rounded-full px-1 text-[0.7rem] leading-5 tabular-nums">
                  {tab.badge}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
