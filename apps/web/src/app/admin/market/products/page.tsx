import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { Input } from "@agrilink/ui/components/input";
import { formatLe } from "@agrilink/validation";
import { HideProductControl } from "@/components/market/admin-client";
import { Pagination } from "@/components/pagination";
import { requirePortal } from "@/server/auth/actor";
import { adminListProducts } from "@/server/market/products";

const STATES = ["all", "active", "hidden"] as const;

/** Moderation: hide or show any listing, with a reason the seller sees. */
export default async function AdminMarketProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; state?: string; page?: string }>;
}) {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("market.admin");
  const tm = await getTranslations("market");
  const sp = await searchParams;
  const r = await adminListProducts(actor, { ...sp, page: Number(sp.page) || 1 });
  return (
    <>
      <PageHeader
        title={t("listings")}
        description={t("listingsHint")}
        actions={
          <Link href="/admin/market" className="text-primary font-semibold">
            {t("title")}
          </Link>
        }
      />
      <form className="mb-4 flex flex-wrap items-end gap-3 text-sm">
        <div className="space-y-1">
          <label htmlFor="q">{t("search")}</label>
          <Input id="q" name="q" type="search" defaultValue={sp.q ?? ""} />
        </div>
        <div className="space-y-1">
          <label htmlFor="state" className="block">
            {t("state")}
          </label>
          <select
            id="state"
            name="state"
            defaultValue={sp.state ?? "all"}
            className="border-input bg-card min-h-10 rounded-lg border px-2"
          >
            {STATES.map((s) => (
              <option key={s} value={s}>
                {t(`st_${s}`)}
              </option>
            ))}
          </select>
        </div>
        <button className="bg-primary text-primary-foreground min-h-10 rounded-lg px-4 font-semibold">
          {t("filter")}
        </button>
      </form>
      <div className="bg-card overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="text-slate border-b text-left">
            <tr>
              <th className="px-4 py-3 font-semibold">{t("products")}</th>
              <th className="px-4 py-3 font-semibold">{t("seller")}</th>
              <th className="px-4 py-3 text-right font-semibold">{t("price")}</th>
              <th className="px-4 py-3 text-right font-semibold">{t("stock")}</th>
              <th className="px-4 py-3 font-semibold">
                <span className="sr-only">{t("actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {r.products.length ? (
              r.products.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <span className="text-ink font-semibold">{p.title}</span>
                    <span className="text-slate block text-xs">
                      {tm(`cat.${p.category.nameKey}`)}
                    </span>
                    {p.hiddenReason ? (
                      <span className="text-kola block text-xs">
                        {t("hiddenBecause", { reason: p.hiddenReason })}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/admin/market/sellers/${p.seller.id}`} className="hover:underline">
                      {p.seller.displayName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatLe(p.priceLe)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {p.stockQty.toString()} {p.unit}
                  </td>
                  <td className="px-4 py-3">
                    <HideProductControl id={p.id} hidden={!!p.hiddenReason} />
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className="text-slate px-4 py-8 text-center">
                  {t("noListings")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination
        page={r.page}
        pages={r.pages}
        total={r.total}
        searchParams={sp}
        basePath="/admin/market/products"
      />
    </>
  );
}
