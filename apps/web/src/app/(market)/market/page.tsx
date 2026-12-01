import Link from "next/link";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { StoreIcon } from "lucide-react";
import { EmptyState } from "@agrilink/ui/components/blocks";
import { CategoryIcon } from "@/components/market/category-icon";
import { DISTRICT_COOKIE, DistrictPicker } from "@/components/market/district-picker";
import { ProductGrid } from "@/components/market/product-card";
import { marketHome } from "@/server/market/catalogue";
import { expireUnpaidLazily } from "@/server/market/orders";

export default async function MarketHome() {
  const t = await getTranslations("market");
  const districtId = (await cookies()).get(DISTRICT_COOKIE)?.value || null;
  await expireUnpaidLazily();
  const home = await marketHome({ districtId });
  const districtName = home.districts.find((d) => d.id === districtId)?.name;
  const empty = !home.inputs.length && !home.produce.length;

  return (
    <div className="space-y-12">
      <section className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <h1 className="font-display text-ink text-[2rem] leading-[1.1] font-extrabold tracking-tight sm:text-5xl">
            {t("heroTitle")}
          </h1>
          <p className="text-slate max-w-prose text-lg">{t("heroBody")}</p>
        </div>
        <DistrictPicker districts={home.districts} value={districtId} />
      </section>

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

      {home.near.length ? (
        <Shelf
          seeAll={t("seeAll")}
          title={t("nearYou", { district: districtName ?? "" })}
          href={`/market/search?district=${districtId}&delivery=true`}
        >
          <ProductGrid items={home.near} />
        </Shelf>
      ) : null}

      {home.produce.length ? (
        <Shelf
          seeAll={t("seeAll")}
          title={t("freshFromCoops")}
          body={t("freshFromCoopsBody")}
          href="/market/search?sellerKind=COOPERATIVE"
        >
          <ProductGrid items={home.produce} />
        </Shelf>
      ) : null}

      {home.inputs.length ? (
        <Shelf
          seeAll={t("seeAll")}
          title={t("farmInputs")}
          body={t("farmInputsBody")}
          href="/market/search?sellerKind=AGRO_DEALER"
        >
          <ProductGrid items={home.inputs} />
        </Shelf>
      ) : null}

      <section className="space-y-4">
        <h2 className="font-display text-ink text-2xl font-semibold">{t("shopByCategory")}</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {home.categories.map((c) => (
            <li key={c.id}>
              <Link
                href={`/market/c/${c.slug}`}
                className="bg-card hover:border-primary flex min-h-16 items-center gap-3 rounded-xl border p-3"
              >
                <CategoryIcon name={c.icon} className="text-indigo size-6 shrink-0" />
                <span className="text-ink font-semibold">{t(`cat.${c.nameKey}`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Shelf({
  title,
  body,
  href,
  seeAll,
  children,
}: {
  seeAll: string;
  title: string;
  body?: string;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-ink text-2xl font-semibold">{title}</h2>
          {body ? <p className="text-slate text-sm">{body}</p> : null}
        </div>
        <Link
          href={href}
          className="text-primary inline-flex shrink-0 items-center gap-1 text-sm font-semibold"
        >
          {seeAll}
        </Link>
      </div>
      {children}
    </section>
  );
}
