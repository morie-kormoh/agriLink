import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ClockIcon, MapPinIcon, PhoneIcon, StoreIcon, TruckIcon, WalletIcon } from "lucide-react";
import { formatLe, formatSlPhone } from "@agrilink/validation";
import { AddToCart } from "@/components/market/add-to-cart";
import { ProductGrid, ProductPhoto, ProvenanceTag } from "@/components/market/product-card";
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
  const { product: p, more, deliveryDistricts } = await load(slug);
  const s = p.seller;
  const user = await getMarketUser();
  const alertSet =
    !!user && p.stockQty.lt(p.minOrderQty) && (await hasStockAlert(user.userId, p.id));
  return (
    <div className="space-y-12">
      <nav aria-label={t("breadcrumb")} className="text-slate text-sm">
        <Link href="/market" className="hover:text-ink">
          {t("market")}
        </Link>
        {" / "}
        <Link href={`/market/c/${p.category.slug}`} className="hover:text-ink">
          {t(`cat.${p.category.nameKey}`)}
        </Link>
      </nav>
      <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-2">
          <ProductPhoto
            id={p.id}
            photoCount={p.photoCount}
            icon={p.category.icon}
            title={p.title}
            className="rounded-xl border"
          />
          {p.photoCount > 1 ? (
            <ul className="grid grid-cols-4 gap-2">
              {Array.from({ length: p.photoCount - 1 }, (_, i) => (
                <li key={i}>
                  <ProductPhoto
                    id={p.id}
                    photoCount={p.photoCount}
                    icon={p.category.icon}
                    title={`${p.title} ${i + 2}`}
                    index={i + 1}
                    className="rounded-lg border"
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="space-y-5">
          <div className="space-y-2">
            <h1 className="font-display text-ink text-3xl leading-tight font-bold">{p.title}</h1>
            <p className="font-display text-ink text-4xl font-bold tabular-nums">
              {formatLe(p.priceLe)}
              <span className="text-slate font-sans text-base font-normal"> / {p.unit}</span>
            </p>
            {p.kind === "PRODUCE" ? <ProvenanceTag source={p.sourceSummary} /> : null}
            <dl className="text-slate flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {p.crop ? (
                <div>
                  <dt className="inline">{t("crop")}: </dt>
                  <dd className="text-ink inline">{p.crop.name}</dd>
                </div>
              ) : null}
              {p.grade ? (
                <div>
                  <dt className="inline">{t("grade")}: </dt>
                  <dd className="text-ink inline">{p.grade}</dd>
                </div>
              ) : null}
              <div>
                <dt className="inline">{t("minOrder")}: </dt>
                <dd className="text-ink inline">
                  {p.minOrderQty.toString()} {p.unit}
                </dd>
              </div>
            </dl>
          </div>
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
          {p.description ? (
            <p className="text-ink max-w-prose leading-7 whitespace-pre-line">{p.description}</p>
          ) : null}

          <section className="bg-card space-y-3 rounded-xl border p-4" aria-labelledby="seller-h">
            <h2 id="seller-h" className="flex items-center gap-2 font-semibold">
              <StoreIcon className="text-indigo size-5" aria-hidden />
              <Link href={`/market/s/${s.slug}`} className="text-ink hover:underline">
                {s.displayName}
              </Link>
              <span className="text-slate text-sm font-normal">· {t(`kind.${s.kind}`)}</span>
            </h2>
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
                <TruckIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                {deliveryDistricts.length
                  ? t("deliversTo", {
                      districts: deliveryDistricts.join(", "),
                      fee: formatLe(s.deliveryFeeLe ?? 0),
                    })
                  : t("pickupOnly")}
              </li>
              <li className="flex gap-2">
                <WalletIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                {s.acceptsCash ? t("payMobileOrCash") : t("payMobile")}
              </li>
              <li className="flex gap-2">
                <PhoneIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                <a href={`tel:${s.phone}`} className="text-ink underline">
                  {formatSlPhone(s.phone)}
                </a>
              </li>
            </ul>
          </section>
        </div>
      </div>
      {more.length ? (
        <section className="space-y-4">
          <h2 className="font-display text-ink text-2xl font-semibold">
            {t("moreFrom", { shop: s.displayName })}
          </h2>
          <ProductGrid items={more} />
        </section>
      ) : null}
    </div>
  );
}
