import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ClockIcon, MapPinIcon, PhoneIcon, StoreIcon } from "lucide-react";
import { EmptyState } from "@agrilink/ui/components/blocks";
import { formatSlPhone } from "@agrilink/validation";
import { ProductGrid } from "@/components/market/product-card";
import { AppError } from "@/server/errors";
import { getShop } from "@/server/market/catalogue";

type Props = { params: Promise<{ slug: string }> };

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

export default async function ShopPage({ params }: Props) {
  const t = await getTranslations("market");
  const { shop, products } = await load((await params).slug);
  return (
    <div className="space-y-8">
      <header className="bg-indigo gara space-y-3 rounded-[20px] p-6 text-white sm:p-8">
        <p className="text-sm text-white/75">{t(`kind.${shop.kind}`)}</p>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">{shop.displayName}</h1>
        {shop.about ? <p className="max-w-prose text-white/85">{shop.about}</p> : null}
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/85">
          <li className="flex items-center gap-1.5">
            <MapPinIcon className="size-4" aria-hidden />
            {shop.pickupAddress}, {shop.district.name}
          </li>
          {shop.pickupHours ? (
            <li className="flex items-center gap-1.5">
              <ClockIcon className="size-4" aria-hidden />
              {shop.pickupHours}
            </li>
          ) : null}
          <li className="flex items-center gap-1.5">
            <PhoneIcon className="size-4" aria-hidden />
            <a href={`tel:${shop.phone}`} className="underline">
              {formatSlPhone(shop.phone)}
            </a>
          </li>
        </ul>
      </header>
      {products.length ? (
        <ProductGrid items={products} />
      ) : (
        <EmptyState icon={StoreIcon} title={t("shopEmpty")} />
      )}
    </div>
  );
}
