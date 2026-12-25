import Link from "next/link";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import {
  ArrowRightIcon,
  BadgeCheckIcon,
  KeyRoundIcon,
  SmartphoneIcon,
  StoreIcon,
  UsersIcon,
} from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { EmptyState } from "@agrilink/ui/components/blocks";
import { CategoryTile } from "@/components/market/category-tile";
import { DISTRICT_COOKIE } from "@/components/market/district-cookie";
import { PackArt } from "@/components/market/product-art";
import { Shelf } from "@/components/market/shelf";
import { ShopCard } from "@/components/market/shop-card";
import { marketHome } from "@/server/market/catalogue";
import { expireUnpaidLazily } from "@/server/market/orders";

const PRODUCE = "/market/search?sellerKind=COOPERATIVE";
const INPUTS = "/market/search?sellerKind=AGRO_DEALER";

export default async function MarketHome() {
  const t = await getTranslations("market");
  const districtId = (await cookies()).get(DISTRICT_COOKIE)?.value || null;
  await expireUnpaidLazily();
  const home = await marketHome({ districtId });
  const districtName = home.districts.find((d) => d.id === districtId)?.name;
  const empty = !home.inputs.length && !home.produce.length;
  const trust = [
    { icon: SmartphoneIcon, title: t("trustPay"), body: t("trustPayBody") },
    { icon: KeyRoundIcon, title: t("trustCode"), body: t("trustCodeBody") },
    { icon: UsersIcon, title: t("trustOrigin"), body: t("trustOriginBody") },
    { icon: BadgeCheckIcon, title: t("trustShops"), body: t("trustShopsBody") },
  ];

  return (
    <div className="space-y-10 lg:space-y-12">
      <div className="space-y-4">
        <section className="grid gap-3 lg:grid-cols-[1fr_19rem] lg:gap-4">
          <div className="bg-indigo gara relative overflow-hidden rounded-2xl p-6 text-white sm:p-9 lg:min-h-[21rem]">
            <div className="relative z-10 max-w-lg space-y-4">
              <h1 className="font-display text-[1.75rem] leading-[1.12] font-extrabold tracking-tight text-balance sm:text-4xl">
                {t("heroTitle")}
              </h1>
              <p className="max-w-sm text-white/85">{t("heroBody")}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="accent" size="lg" className="h-12" asChild>
                  <Link href={PRODUCE}>{t("shopProduce")}</Link>
                </Button>
                <Button
                  size="lg"
                  className="h-12 bg-white/12 text-white shadow-none hover:bg-white/20"
                  asChild
                >
                  <Link href={INPUTS}>{t("shopInputs")}</Link>
                </Button>
              </div>
            </div>
            <div
              className="absolute right-2 -bottom-1 hidden items-end sm:flex lg:right-5"
              aria-hidden
            >
              <PackArt icon="Droplet" className="-mr-12 w-36" />
              <PackArt icon="Wheat" className="z-10 w-52" />
              <PackArt icon="Salad" className="-ml-14 w-36" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-4">
            <Promo
              href={PRODUCE}
              icon="Bean"
              title={t("freshFromCoops")}
              cta={t("seeAll")}
              className="bg-[#e3f3e6]"
            />
            <Promo
              href={INPUTS}
              icon="Sprout"
              title={t("farmInputs")}
              cta={t("seeAll")}
              className="bg-[#fdf0d2]"
            />
          </div>
        </section>

        <ul className="bg-card grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border p-4 lg:grid-cols-4 lg:p-5">
          {trust.map((x) => (
            <li key={x.title} className="flex gap-2.5 max-sm:items-center">
              <x.icon className="text-primary size-6 shrink-0" aria-hidden />
              <span className="text-sm">
                <span className="text-ink block font-semibold">{x.title}</span>
                <span className="text-slate max-sm:hidden">{x.body}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {empty ? (
        <EmptyState
          icon={StoreIcon}
          title={t("emptyMarket")}
          description={t("emptyMarketHint")}
          action={
            <Link href="/market/sell" className="text-primary font-semibold underline">
              {t("openShop")}
            </Link>
          }
        />
      ) : null}

      <section>
        <div className="mb-3 flex items-end justify-between gap-4">
          <h2 className="font-display text-ink text-xl font-bold sm:text-2xl">
            {t("shopByCategory")}
          </h2>
          <Link
            href="/market/categories"
            className="text-primary text-sm font-semibold hover:underline"
          >
            {t("seeAll")}
          </Link>
        </div>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6">
          {home.categories.map((c) => (
            <li key={c.id}>
              <CategoryTile
                slug={c.slug}
                icon={c.icon}
                label={t(`cat.${c.nameKey}`)}
                note={t("productsCount", { count: c.count })}
              />
            </li>
          ))}
        </ul>
      </section>

      <Shelf
        title={t("popular")}
        body={t("popularBody")}
        href="/market/search?sort=popular"
        items={home.popular}
      />
      <Shelf
        title={t("nearYou", { district: districtName ?? "" })}
        href={`/market/search?district=${districtId}&delivery=true`}
        items={home.near}
      />
      <Shelf
        title={t("freshFromCoops")}
        body={t("freshFromCoopsBody")}
        href={PRODUCE}
        items={home.produce}
      />
      <Shelf title={t("farmInputs")} body={t("farmInputsBody")} href={INPUTS} items={home.inputs} />

      {home.shops.length ? (
        <section>
          <h2 className="font-display text-ink mb-3 text-xl font-bold sm:text-2xl">{t("shops")}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
            {home.shops.map((s) => (
              <li key={s.id} className="min-w-0">
                <ShopCard shop={s} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-[#fdf0d2] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="max-w-xl space-y-1">
          <h2 className="font-display text-ink text-xl font-bold sm:text-2xl">{t("sellBanner")}</h2>
          <p className="text-ink/80">{t("sellBannerBody")}</p>
        </div>
        <Button size="lg" className="h-12 shrink-0" asChild>
          <Link href="/market/sell">{t("openShop")}</Link>
        </Button>
      </section>
    </div>
  );
}

function Promo({
  href,
  icon,
  title,
  cta,
  className,
}: {
  href: string;
  icon: string;
  title: string;
  cta: string;
  className: string;
}) {
  return (
    <Link
      href={href}
      className={`group relative flex min-h-36 flex-col justify-between overflow-hidden rounded-2xl p-4 lg:p-5 ${className}`}
    >
      <span className="font-display text-ink relative z-10 leading-tight font-bold lg:text-lg">
        {title}
      </span>
      <span className="text-ink relative z-10 inline-flex items-center gap-1 text-sm font-semibold group-hover:underline">
        {cta} <ArrowRightIcon className="size-4" aria-hidden />
      </span>
      <PackArt
        icon={icon}
        className="absolute -right-5 -bottom-5 w-28 transition-transform group-hover:scale-105 motion-reduce:transition-none lg:-right-2 lg:w-36"
      />
    </Link>
  );
}
