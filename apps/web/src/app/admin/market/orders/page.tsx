import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { formatLe } from "@agrilink/validation";
import { AdminCancelOrder } from "@/components/market/admin-client";
import { OrderStatusBadge } from "@/components/market/order-status";
import { requirePortal } from "@/server/auth/actor";
import { OPEN_STATUSES, adminListOrders } from "@/server/market/orders";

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

export default async function AdminMarketOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("market.admin");
  const tm = await getTranslations("market");
  const { status } = await searchParams;
  const valid = status && STATUSES.includes(status) ? status : undefined;
  const { orders } = await adminListOrders(actor, { status: valid });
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
      <form className="mb-4 flex items-center gap-2 text-sm">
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
        <button className="bg-primary text-primary-foreground min-h-10 rounded-lg px-3 font-semibold">
          {t("filter")}
        </button>
      </form>
      <div className="bg-card overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <tbody className="divide-y">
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
