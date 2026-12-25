import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import {
  BadgeCheckIcon,
  ClockIcon,
  MapPinIcon,
  PhoneIcon,
  StoreIcon,
  TruckIcon,
  WalletIcon,
} from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { cn } from "@agrilink/ui/lib/utils";
import { EmptyState } from "@agrilink/ui/components/blocks";
import { formatSlPhone } from "@agrilink/validation";
import { Crumbs } from "@/components/market/crumbs";
import { ProductGrid } from "@/components/market/product-card";
import { ShopMark } from "@/components/market/shop-card";
import { AppError } from "@/server/errors";
import { getShop } from "@/server/market/catalogue";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ category?: string | string[] }>;
};

async function load(slug: string) {
  try {
    return await getShop(slug);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: Props) {
  const { shop } = await load((await params).slug);
  return { title: shop.displayName };
}

export default async function ShopPage({ params, searchParams }: Props) {
  const t = await getTranslations("market");
  const { shop, products } = await load((await params).slug);
  const { category } = await searchParams;
  const categories = [...new Map(products.map((p) => [p.category.slug, p.category])).values()];
  const chosen = categories.find((c) => c.slug === category)?.slug;
  const shown = chosen ? products.filter((p) => p.category.slug === chosen) : products;
  const href = `/market/s/${shop.slug}`;
  const facts = [
    { icon: MapPinIcon, text: `${shop.pickupAddress}, ${shop.district.name}` },
    { icon: ClockIcon, text: shop.pickupHours },
    { icon: TruckIcon, text: shop.deliversTo.length ? t("delivers") : t("pickupOnly") },
    { icon: WalletIcon, text: shop.acceptsCash ? t("payMobileOrCash") : t("payMobile") },
  ].filter((f) => f.text);

  return (
    <>
      <Crumbs items={[{ label: shop.displayName }]} />
      <header className="bg-card mb-6 overflow-hidden rounded-2xl border">
        <div
          className={cn(
            "gara h-20 sm:h-28",
            shop.kind === "COOPERATIVE" ? "bg-primary" : "bg-indigo",
          )}
        />
        <div className="space-y-4 px-5 pb-5 sm:px-7 sm:pb-6">
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <ShopMark
              name={shop.displayName}
              kind={shop.kind}
              className="ring-card -mt-9 size-20 text-2xl ring-4"
            />
            <div className="min-w-0 flex-1 basis-60 pt-3">
              <h1 className="font-display text-ink text-2xl leading-tight font-bold sm:text-3xl">
                {shop.displayName}
              </h1>
              <p className="text-slate flex items-center gap-1.5 text-sm">
                <BadgeCheckIcon className="text-primary size-4 shrink-0" aria-hidden />
                {t(`kind.${shop.kind}`)}, {t("shopChecked")}
              </p>
            </div>
            <Button variant="outline" className="min-h-11" asChild>
              <a href={`tel:${shop.phone}`}>
                <PhoneIcon /> {formatSlPhone(shop.phone)}
              </a>
            </Button>
          </div>
          {shop.about ? <p className="text-ink max-w-prose">{shop.about}</p> : null}
          <ul className="text-slate flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {facts.map((f) => (
              <li key={f.text} className="flex items-center gap-1.5">
                <f.icon className="text-teal size-4 shrink-0" aria-hidden />
                {f.text}
              </li>
            ))}
          </ul>
        </div>
      </header>

      {categories.length > 1 ? (
        <nav aria-label={t("categories")} className="mb-4">
          <ul className="flex flex-wrap gap-2 text-sm">
            {[{ slug: undefined, nameKey: "" }, ...categories].map((c) => (
              <li key={c.slug ?? "all"}>
                <Link
                  href={c.slug ? `${href}?category=${c.slug}` : href}
                  scroll={false}
                  aria-current={c.slug === chosen ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-10 items-center rounded-full border px-4 font-semibold",
                    c.slug === chosen
                      ? "bg-indigo border-indigo text-white"
                      : "bg-card text-ink hover:border-primary",
                  )}
                >
                  {c.slug ? t(`cat.${c.nameKey}`) : t("allProducts")}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {shown.length ? (
        <ProductGrid items={shown} />
      ) : (
        <EmptyState icon={StoreIcon} title={t("shopEmpty")} />
      )}
    </>
  );
}
