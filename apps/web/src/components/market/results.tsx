import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PackageSearchIcon, XIcon } from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";
import { EmptyState } from "@agrilink/ui/components/blocks";
import { formatLe } from "@agrilink/validation";
import { Pagination } from "@/components/pagination";
import {
  listCategories,
  listDistricts,
  PAGE_SIZE,
  type searchProducts,
} from "@/server/market/catalogue";
import { Filters } from "./filters";
import { ProductGrid } from "./product-card";

type Result = Awaited<ReturnType<typeof searchProducts>>;

/** Filters, chips for the filters that are on, products and pages. Category and search pages. */
export async function ResultsView({
  result,
  basePath,
  searchParams,
  keepCategory,
  category,
}: {
  result: Result;
  basePath: string;
  searchParams: Record<string, string | string[] | undefined>;
  /** On the search page: the category stays a parameter */
  keepCategory?: string;
  /** The category being shown */
  category?: string;
}) {
  const [t, districts, categories] = await Promise.all([
    getTranslations("market"),
    listDistricts(),
    listCategories(),
  ]);
  const f = result.filters;

  /** This page without some filters (and back on page 1). */
  const without = (...drop: string[]) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(searchParams))
      if (typeof v === "string" && v && k !== "page" && !drop.includes(k)) sp.set(k, v);
    const query = sp.toString();
    return query ? `${basePath}?${query}` : basePath;
  };
  const districtName = districts.find((d) => d.id === f.district)?.name;
  const kept = categories.find((c) => c.slug === keepCategory);
  const chips = [
    kept && { key: ["category"], label: t(`cat.${kept.nameKey}`) },
    districtName && { key: ["district"], label: districtName },
    f.sellerKind && { key: ["sellerKind"], label: t(`kind.${f.sellerKind}`) },
    (f.minPrice != null || f.maxPrice != null) && {
      key: ["minPrice", "maxPrice"],
      label:
        f.minPrice != null && f.maxPrice != null
          ? `${formatLe(f.minPrice)} – ${formatLe(f.maxPrice)}`
          : f.minPrice != null
            ? `${t("priceFrom")} ${formatLe(f.minPrice)}`
            : `${t("priceTo")} ${formatLe(f.maxPrice ?? 0)}`,
    },
    f.inStock && { key: ["inStock"], label: t("inStockOnly") },
    f.delivery && {
      key: ["delivery"],
      label: districtName ? t("deliveryOnly") : t("deliversAny"),
    },
  ].filter((c) => !!c);

  // Moving to another category keeps the search words, not the other filters.
  const categoryHref = (slug: string) =>
    f.q ? `/market/search?${new URLSearchParams({ q: f.q, category: slug })}` : `/market/c/${slug}`;
  const from = (result.page - 1) * PAGE_SIZE + 1;

  return (
    <Filters
      basePath={basePath}
      values={{
        q: f.q,
        district: f.district,
        sellerKind: f.sellerKind,
        delivery: f.delivery,
        inStock: f.inStock,
        minPrice: f.minPrice,
        maxPrice: f.maxPrice,
        sort: f.sort,
      }}
      keepCategory={keepCategory}
      districts={districts}
      active={chips.length}
      summary={
        result.pages > 1 && result.items.length
          ? t("showing", { from, to: from + result.items.length - 1, total: result.total })
          : t("resultsCount", { count: result.total })
      }
      categories={
        <nav aria-label={t("categories")} className="max-lg:hidden">
          <p className="text-ink mb-1 font-semibold">{t("categories")}</p>
          <ul>
            {categories
              .filter((c) => c.count || c.slug === category)
              .map((c) => (
                <li key={c.id}>
                  <Link
                    href={categoryHref(c.slug)}
                    aria-current={c.slug === category ? "page" : undefined}
                    className={cn(
                      "-mx-2 flex min-h-11 items-center justify-between rounded-lg px-2 lg:min-h-8",
                      c.slug === category
                        ? "bg-secondary text-indigo font-semibold"
                        : "text-slate hover:text-ink",
                    )}
                  >
                    {t(`cat.${c.nameKey}`)}
                    <span className="tabular-nums">{c.count}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </nav>
      }
      chips={
        chips.length ? (
          <ul className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            {chips.map((c) => (
              <li key={c.label}>
                <Link
                  href={without(...c.key)}
                  aria-label={t("removeFilter", { name: c.label })}
                  className="bg-secondary text-indigo hover:bg-secondary/70 inline-flex min-h-9 items-center gap-1.5 rounded-full pr-2.5 pl-3.5 font-semibold"
                >
                  {c.label} <XIcon className="size-4" aria-hidden />
                </Link>
              </li>
            ))}
            {chips.length > 1 ? (
              <li>
                <Link
                  href={without(...chips.flatMap((c) => c.key))}
                  className="text-primary px-1 font-semibold hover:underline"
                >
                  {t("clearAll")}
                </Link>
              </li>
            ) : null}
          </ul>
        ) : null
      }
    >
      {result.items.length ? (
        <>
          <ProductGrid items={result.items} className="lg:grid-cols-4" />
          {result.pages > 1 ? (
            <Pagination
              page={result.page}
              pages={result.pages}
              total={result.total}
              searchParams={searchParams}
              basePath={basePath}
            />
          ) : null}
        </>
      ) : (
        <EmptyState
          icon={PackageSearchIcon}
          title={t("noResults")}
          description={t("noResultsHint")}
          action={
            <Link href="/market" className="text-primary font-semibold underline">
              {t("backToMarket")}
            </Link>
          }
        />
      )}
    </Filters>
  );
}
