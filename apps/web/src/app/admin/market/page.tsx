import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader, StatusBadge } from "@agrilink/ui/components/blocks";
import { SellerStatusControls } from "@/components/market/admin-client";
import { requirePortal } from "@/server/auth/actor";
import { adminListOrders } from "@/server/market/orders";
import { listSellersForAdmin } from "@/server/market/sellers";

/** AgriLink Market admin: approve shops, see flagged orders. */
export default async function AdminMarketPage() {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("market.admin");
  const tm = await getTranslations("market");
  const [sellers, orders] = await Promise.all([
    listSellersForAdmin(actor),
    adminListOrders(actor, { flagged: true }),
  ]);
  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <span className="flex gap-4">
            <Link href="/admin/market/products" className="text-primary font-semibold">
              {t("listings")}
            </Link>
            <Link href="/admin/market/orders" className="text-primary font-semibold">
              {t("allOrders")}
            </Link>
          </span>
        }
      />
      <div className="space-y-6">
        {orders.flaggedCount ? (
          <section className="bg-kola/10 space-y-2 rounded-xl p-4">
            <h2 className="font-semibold">{t("flagged", { count: orders.flaggedCount })}</h2>
            <ul className="space-y-1 text-sm">
              {orders.orders.map((o) => (
                <li key={o.id}>
                  <span className="font-mono font-semibold">{o.ref}</span> · {o.seller.displayName}{" "}
                  · {o.flagged}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className="bg-card overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="text-slate border-b text-left">
              <tr>
                <th className="px-4 py-3 font-semibold">{t("shop")}</th>
                <th className="px-4 py-3 font-semibold">{t("type")}</th>
                <th className="px-4 py-3 font-semibold">{t("district")}</th>
                <th className="px-4 py-3 text-right font-semibold">{t("products")}</th>
                <th className="px-4 py-3 text-right font-semibold">{t("orders")}</th>
                <th className="px-4 py-3 font-semibold">{t("status")}</th>
                <th className="px-4 py-3 font-semibold">
                  <span className="sr-only">{t("actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {sellers.length ? (
                sellers.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/market/sellers/${s.id}`}
                        className="font-semibold hover:underline"
                      >
                        {s.displayName}
                      </Link>
                      <span className="text-slate block text-xs">{s.org.name}</span>
                    </td>
                    <td className="px-4 py-3">{tm(`kind.${s.kind}`)}</td>
                    <td className="px-4 py-3">{s.district.name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{s._count.products}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{s._count.orders}</td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        tone={
                          s.status === "ACTIVE"
                            ? "success"
                            : s.status === "PENDING"
                              ? "warning"
                              : "destructive"
                        }
                      >
                        {t(`s_${s.status}`)}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3">
                      <SellerStatusControls id={s.id} status={s.status} />
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="text-slate px-4 py-8 text-center">
                    {t("noShops")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
