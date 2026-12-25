import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { formatLe } from "@agrilink/validation";
import { AdminCancelOrder } from "@/components/market/admin-client";
import { OrderStatusBadge } from "@/components/market/order-status";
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
  searchParams: Promise<{ status?: string; seller?: string; from?: string; to?: string }>;
}) {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("market.admin");
  const tm = await getTranslations("market");
  const { status, seller, from, to } = await searchParams;
  const valid = status && STATUSES.includes(status) ? status : undefined;
  const [{ orders }, sellers] = await Promise.all([
    adminListOrders(actor, {
      status: valid,
      sellerId: seller || undefined,
      from: day(from),
      to: day(to),
    }),
    listSellersForAdmin(actor),
  ]);
  return (
    <>
      <PageHeader
        title={t("allOrders")}
        actions={
          <Link href="/admin/market" className="text-primary font-semibold">
            {t("title")}
          </Link>
        }
      />
      <form className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="st" className="text-slate">
          {t("status")}
        </label>
        <select
          id="st"
          name="status"
          defaultValue={valid ?? ""}
          className="border-input bg-card min-h-10 rounded-lg border px-2"
        >
          <option value="">{t("any")}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {tm(`status.${s}`)}
            </option>
          ))}
        </select>
        <label htmlFor="se" className="text-slate">
          {t("seller")}
        </label>
        <select
          id="se"
          name="seller"
          defaultValue={seller ?? ""}
          className="border-input bg-card min-h-10 rounded-lg border px-2"
        >
          <option value="">{t("any")}</option>
          {sellers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.displayName}
            </option>
          ))}
        </select>
        {(["from", "to"] as const).map((k) => (
          <label key={k} className="text-slate flex items-center gap-2">
            {t(k)}
            <input
              type="date"
              name={k}
              defaultValue={(k === "from" ? from : to) ?? ""}
              className="border-input bg-card text-ink min-h-10 rounded-lg border px-2"
            />
          </label>
        ))}
        <button className="bg-primary text-primary-foreground min-h-10 rounded-lg px-3 font-semibold">
          {t("filter")}
        </button>
      </form>
      <div className="bg-card overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <tbody className="divide-y">
            {orders.length ? null : (
              <tr>
                <td className="text-slate px-4 py-8 text-center">{t("noOrders")}</td>
              </tr>
            )}
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="px-4 py-3 font-mono font-semibold">{o.ref}</td>
                <td className="px-4 py-3">{o.seller.displayName}</td>
                <td className="px-4 py-3">{o.customerName}</td>
                <td className="px-4 py-3 tabular-nums">{formatLe(o.totalLe)}</td>
                <td className="px-4 py-3">
                  <OrderStatusBadge status={o.status} />
                  {o.flagged ? <span className="text-kola block text-xs">{o.flagged}</span> : null}
                </td>
                <td className="text-slate px-4 py-3">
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
    </>
  );
}
