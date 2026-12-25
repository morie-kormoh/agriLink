import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import {
  CircleCheckIcon,
  ClockIcon,
  KeyRoundIcon,
  MapPinIcon,
  PhoneIcon,
  TruckIcon,
  UsersIcon,
  WalletIcon,
} from "lucide-react";
import { formatLe, formatSlPhone } from "@agrilink/validation";
import { AddToCart } from "@/components/market/add-to-cart";
import { Crumbs } from "@/components/market/crumbs";
import { Gallery } from "@/components/market/gallery";
import { ProductPhoto } from "@/components/market/product-card";
import { Shelf } from "@/components/market/shelf";
import { ShopMark } from "@/components/market/shop-card";
import { AppError } from "@/server/errors";
import { getMarketUser } from "@/server/market/actor";
import { hasStockAlert } from "@/server/market/alerts";
import { getProduct } from "@/server/market/catalogue";

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string) {
  try {
    return await getProduct(slug);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: Props) {
  const { product } = await load((await params).slug);
  return { title: product.title, description: product.description ?? undefined };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const t = await getTranslations("market");
  const { product: p, more, similar, orders, deliveryDistricts } = await load(slug);
  const s = p.seller;
  const user = await getMarketUser();
  const alertSet =
    !!user && p.stockQty.lt(p.minOrderQty) && (await hasStockAlert(user.userId, p.id));
  const source = p.sourceSummary as { farmers?: number; districts?: string[] } | null;
  const category = t(`cat.${p.category.nameKey}`);
  const out = p.stockQty.lt(p.minOrderQty);
  const specs = [
    [t("categoryLabel"), category],
    [t("crop"), p.crop?.name],
    [t("grade"), p.grade],
    [t("soldPer"), p.unit],
    [t("minOrder"), `${p.minOrderQty} ${p.unit}`],
    [t("district"), s.district.name],
  ].filter((x): x is [string, string] => !!x[1]);

  return (
    <div className="space-y-10 lg:space-y-12">
      <div>
        <Crumbs
          items={[{ label: category, href: `/market/c/${p.category.slug}` }, { label: p.title }]}
        />
        <div className="grid items-start gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_18rem] lg:grid-rows-[auto_1fr] lg:gap-x-8">
          <div className="sm:row-span-2">
            {p.photoCount ? (
              <Gallery id={p.id} count={p.photoCount} title={p.title} />
            ) : (
              <ProductPhoto
                id={p.id}
                photoCount={0}
                icon={p.category.icon}
                title={p.title}
                className="rounded-2xl border"
              />
            )}
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-ink text-2xl leading-tight font-bold sm:text-3xl">
              {p.title}
            </h1>
            <p className="text-slate text-sm">
              {t("soldBy")}{" "}
              <Link
                href={`/market/s/${s.slug}`}
                className="text-primary font-semibold hover:underline"
              >
                {s.displayName}
              </Link>
              {orders ? <> · {t("orderedTimes", { count: orders })}</> : null}
            </p>
            <p className="font-display text-ink pt-1 text-4xl font-bold tabular-nums">
              {formatLe(p.priceLe)}
              <span className="text-slate font-sans text-base font-normal"> / {p.unit}</span>
            </p>
          </div>

          <div className="space-y-4 lg:sticky lg:top-34 lg:col-start-3 lg:row-span-2 lg:row-start-1">
            <div className="bg-card space-y-4 rounded-2xl border p-4 lg:p-5">
              {out ? null : (
                <p className="text-primary flex items-center gap-1.5 font-semibold">
                  <CircleCheckIcon className="size-5" aria-hidden />
                  {t("inStock", { qty: p.stockQty.toString(), unit: p.unit })}
                </p>
              )}
              <AddToCart
                productId={p.id}
                unit={p.unit}
                priceLe={p.priceLe.toFixed(2)}
                minOrderQty={Number(p.minOrderQty)}
                stepQty={Number(p.stepQty)}
                stockQty={Number(p.stockQty)}
                signInHref={
                  user ? null : `/market/login?next=${encodeURIComponent(`/market/p/${slug}`)}`
                }
                alertSet={alertSet}
              />
              <ul className="text-slate space-y-2.5 border-t pt-4 text-sm">
                <li className="flex gap-2.5">
                  <TruckIcon className="text-teal size-5 shrink-0" aria-hidden />
                  {deliveryDistricts.length
                    ? t("deliversTo", {
                        districts: deliveryDistricts.join(", "),
                        fee: formatLe(s.deliveryFeeLe ?? 0),
                      })
                    : t("pickupOnly")}
                </li>
                <li className="flex gap-2.5">
                  <WalletIcon className="text-teal size-5 shrink-0" aria-hidden />
                  {s.acceptsCash ? t("payMobileOrCash") : t("payMobile")}
                </li>
                <li className="flex gap-2.5">
                  <KeyRoundIcon className="text-teal size-5 shrink-0" aria-hidden />
                  {t("trustCodeBody")}
                </li>
              </ul>
            </div>

            <section
              className="bg-card space-y-3 rounded-2xl border p-4 lg:p-5"
              aria-labelledby="seller-h"
            >
              <div className="flex items-center gap-3">
                <ShopMark name={s.displayName} kind={s.kind} className="size-11 text-base" />
                <div className="min-w-0">
                  <h2 id="seller-h" className="text-ink truncate font-semibold">
                    <Link href={`/market/s/${s.slug}`} className="hover:underline">
                      {s.displayName}
                    </Link>
                  </h2>
                  <p className="text-slate text-sm">{t(`kind.${s.kind}`)}</p>
                </div>
              </div>
              <ul className="text-slate space-y-2 text-sm">
                <li className="flex gap-2">
                  <MapPinIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {t("pickupAt", { address: s.pickupAddress, district: s.district.name })}
                </li>
                {s.pickupHours ? (
                  <li className="flex gap-2">
                    <ClockIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {s.pickupHours}
                  </li>
                ) : null}
                <li className="flex gap-2">
                  <PhoneIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <a href={`tel:${s.phone}`} className="text-ink underline">
                    {formatSlPhone(s.phone)}
                  </a>
                </li>
              </ul>
            </section>
          </div>

          <div className="space-y-5 sm:col-span-2 lg:col-span-1 lg:col-start-2 lg:row-start-2">
            {source?.farmers ? (
              <div className="bg-paddy/10 flex gap-3 rounded-xl p-4">
                <UsersIcon className="text-paddy mt-0.5 size-5 shrink-0" aria-hidden />
                <div className="text-sm">
                  <p className="text-ink font-semibold">
                    {source.districts?.length
                      ? t("fromFarmersIn", {
                          count: source.farmers,
                          where: source.districts.join(", "),
                        })
                      : t("fromFarmers", { count: source.farmers })}
                  </p>
                  <p className="text-slate">{t("freshFromCoopsBody")}</p>
                </div>
              </div>
            ) : null}
            {p.description ? (
              <p className="text-ink leading-7 whitespace-pre-line">{p.description}</p>
            ) : null}
            <section aria-labelledby="specs-h">
              <h2 id="specs-h" className="text-ink mb-2 text-lg font-semibold">
                {t("details")}
              </h2>
              <dl className="divide-y border-y text-sm">
                {specs.map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[9rem_1fr] gap-3 py-2">
                    <dt className="text-slate">{k}</dt>
                    <dd className="text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>
      </div>
      <Shelf title={t("similar")} href={`/market/c/${p.category.slug}`} items={similar} />
      <Shelf
        title={t("moreFrom", { shop: s.displayName })}
        href={`/market/s/${s.slug}`}
        items={more}
      />
    </div>
  );
}
