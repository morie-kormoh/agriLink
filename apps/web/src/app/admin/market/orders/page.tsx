import { getTranslations } from "next-intl/server";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { Input } from "@agrilink/ui/components/input";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import { formatLe } from "@agrilink/validation";
import { FilterBar, FilterField } from "@/components/filter-bar";
import { AdminCancelOrder } from "@/components/market/admin-client";
import { MarketTabs } from "@/components/market/admin-tabs";
import { OrderStatusBadge } from "@/components/market/order-status";
import { Pagination } from "@/components/pagination";
import { requirePortal } from "@/server/auth/actor";
import { OPEN_STATUSES, adminListOrders } from "@/server/market/orders";
import { listSellersForAdmin } from "@/server/market/sellers";

const STATUSES = [
  "PENDING_PAYMENT",
  "PLACED",
  "PAID",
  "PREPARING",
  "READY",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
  "REFUNDED",
];

/** yyyy-mm-dd from a date field; anything else is ignored. */
function day(v: string | undefined) {
  const d = v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null;
  return d && !Number.isNaN(d.getTime()) ? d : undefined;
}

export default async function AdminMarketOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    seller?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}) {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("market.admin");
  const tm = await getTranslations("market");
  const sp = await searchParams;
  const { status, seller, from, to } = sp;
  const valid = status && STATUSES.includes(status) ? status : undefined;
  const [{ orders, page, pages, total }, sellers] = await Promise.all([
    adminListOrders(actor, {
      status: valid,
      sellerId: seller || undefined,
      from: day(from),
      to: day(to),
      page: Number(sp.page) || 1,
    }),
    listSellersForAdmin(actor),
  ]);
  return (
    <>
      <PageHeader title={t("allOrders")} description={t("ordersHint")} />
      <MarketTabs current="orders" />
      <FilterBar basePath="/admin/market/orders" active={!!(valid || seller || from || to)}>
        <FilterField id="st" label={t("status")} className="sm:w-44">
          <NativeSelect id="st" name="status" defaultValue={valid ?? ""}>
            <option value="">{t("any")}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {tm(`status.${s}`)}
              </option>
            ))}
          </NativeSelect>
        </FilterField>
        <FilterField id="se" label={t("seller")} className="sm:w-52">
          <NativeSelect id="se" name="seller" defaultValue={seller ?? ""}>
            <option value="">{t("any")}</option>
            {sellers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.displayName}
              </option>
            ))}
          </NativeSelect>
        </FilterField>
        {(["from", "to"] as const).map((k) => (
          <FilterField key={k} id={k} label={t(k)}>
            <Input
              id={k}
              type="date"
              name={k}
              defaultValue={(k === "from" ? from : to) ?? ""}
              className="px-2.5"
            />
          </FilterField>
        ))}
      </FilterBar>
      <div className="bg-card relative overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="text-slate border-b text-left">
            <tr>
              <th className="px-4 py-3 font-semibold">{t("order")}</th>
              <th className="px-4 py-3 font-semibold">{t("seller")}</th>
              <th className="px-4 py-3 font-semibold">{t("customer")}</th>
              <th className="px-4 py-3 text-right font-semibold">{t("amount")}</th>
              <th className="px-4 py-3 font-semibold">{t("status")}</th>
              <th className="px-4 py-3 font-semibold">{t("placed")}</th>
              <th className="px-4 py-3">
                <span className="sr-only">{t("actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {orders.length ? null : (
              <tr>
                <td colSpan={7} className="text-slate px-4 py-8 text-center">
                  {t("noOrders")}
                </td>
              </tr>
            )}
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="px-4 py-3 font-mono font-semibold whitespace-nowrap">{o.ref}</td>
                <td className="px-4 py-3 whitespace-nowrap">{o.seller.displayName}</td>
                <td className="px-4 py-3 whitespace-nowrap">{o.customerName}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                  {formatLe(o.totalLe)}
                </td>
                <td className="px-4 py-3">
                  <OrderStatusBadge status={o.status} />
                  {o.flagged ? <span className="text-kola block text-xs">{o.flagged}</span> : null}
                </td>
                <td className="text-slate px-4 py-3 whitespace-nowrap">
                  {o.createdAt.toLocaleString("en-GB", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </td>
                <td className="px-4 py-3">
                  {OPEN_STATUSES.includes(o.status) ? <AdminCancelOrder orderRef={o.ref} /> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        page={page}
        pages={pages}
        total={total}
        searchParams={sp}
        basePath="/admin/market/orders"
      />
    </>
  );
}
