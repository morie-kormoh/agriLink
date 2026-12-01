import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PackageSearchIcon } from "lucide-react";
import { EmptyState } from "@agrilink/ui/components/blocks";
import { Pagination } from "@/components/pagination";
import type { searchProducts } from "@/server/market/catalogue";
import { listDistricts } from "@/server/market/catalogue";
import { ProductGrid } from "./product-card";

type Result = Awaited<ReturnType<typeof searchProducts>>;

/** Filters (plain GET form) + product grid + pages. Used by category and search pages. */
export async function ResultsView({
  result,
  basePath,
  searchParams,
  keepCategory,
}: {
  result: Result;
  basePath: string;
  searchParams: Record<string, string | string[] | undefined>;
  keepCategory?: string;
}) {
  const t = await getTranslations("market");
  const districts = await listDistricts();
  const f = result.filters;
  return (
    <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
      <form
        action={basePath}
        className="bg-card h-fit space-y-4 rounded-xl border p-4 text-sm lg:sticky lg:top-40"
        aria-label={t("filters")}
      >
        {f.q ? <input type="hidden" name="q" value={f.q} /> : null}
        {keepCategory ? <input type="hidden" name="category" value={keepCategory} /> : null}
        <label className="block space-y-1.5">
          <span className="text-slate">{t("district")}</span>
          <select
            name="district"
            defaultValue={f.district ?? ""}
            className="border-input bg-card min-h-11 w-full rounded-lg border px-2"
          >
            <option value="">{t("anyDistrict")}</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5">
          <span className="text-slate">{t("sellerType")}</span>
          <select
            name="sellerKind"
            defaultValue={f.sellerKind ?? ""}
            className="border-input bg-card min-h-11 w-full rounded-lg border px-2"
          >
            <option value="">{t("anySeller")}</option>
            <option value="COOPERATIVE">{t("kind.COOPERATIVE")}</option>
            <option value="AGRO_DEALER">{t("kind.AGRO_DEALER")}</option>
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            name="delivery"
            value="true"
            defaultChecked={!!f.delivery}
            className="size-5"
          />
          {t("deliveryOnly")}
        </label>
        <label className="block space-y-1.5">
          <span className="text-slate">{t("sort")}</span>
          <select
            name="sort"
            defaultValue={f.sort}
            className="border-input bg-card min-h-11 w-full rounded-lg border px-2"
          >
            <option value="new">{t("sortNew")}</option>
            <option value="price_asc">{t("sortPriceAsc")}</option>
            <option value="price_desc">{t("sortPriceDesc")}</option>
          </select>
        </label>
        <button className="bg-primary text-primary-foreground min-h-11 w-full rounded-xl font-semibold">
          {t("applyFilters")}
        </button>
      </form>
      <div>
        <p className="text-slate mb-3 text-sm" aria-live="polite">
          {t("resultsCount", { count: result.total })}
        </p>
        {result.items.length ? (
          <>
            <ProductGrid items={result.items} />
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
      </div>
    </div>
  );
}
