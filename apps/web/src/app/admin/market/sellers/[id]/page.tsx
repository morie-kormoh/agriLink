import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronLeftIcon } from "lucide-react";
import { PageHeader, StatusBadge } from "@agrilink/ui/components/blocks";
import { formatLe, formatSlPhone } from "@agrilink/validation";
import {
  HideProductControl,
  RemoveShopImageControl,
  SellerStatusControls,
} from "@/components/market/admin-client";
import { OrderStatusBadge } from "@/components/market/order-status";
import { ShopCover, ShopMark } from "@/components/market/shop-card";
import { requirePortal } from "@/server/auth/actor";
import { getSellerForAdmin } from "@/server/market/sellers";

export default async function AdminSellerPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("market.admin");
  const tm = await getTranslations("market");
  const s = await getSellerForAdmin(actor, (await params).id);
  return (
    <>
      <Link
        href="/admin/market"
        className="text-muted-foreground hover:text-ink mb-2 inline-flex items-center gap-1 text-sm font-semibold"
      >
        <ChevronLeftIcon className="size-4" aria-hidden /> {t("title")}
      </Link>
      <PageHeader
        title={s.displayName}
        description={`${tm(`kind.${s.kind}`)} · ${s.org.name} · ${s.district.name} · ${formatSlPhone(s.phone)}`}
        actions={<SellerStatusControls id={s.id} name={s.displayName} status={s.status} />}
      />
      <div className="space-y-6">
        <p className="text-sm">
          <StatusBadge
            tone={
              s.status === "ACTIVE" ? "success" : s.status === "PENDING" ? "warning" : "destructive"
            }
          >
            {t(`s_${s.status}`)}
          </StatusBadge>{" "}
          {s.statusReason}
          {s.kind === "AGRO_DEALER"
            ? ` · ${s.org.agroDealer?.verified ? t("dealerVerified") : t("dealerNotVerified")}`
            : ""}
        </p>
        {s.logoAt || s.coverAt ? (
          <section className="bg-card overflow-hidden rounded-xl border">
            <ShopCover shop={s} />
            <div className="flex flex-wrap items-end gap-3 px-4 pb-4">
              <ShopMark shop={s} className="ring-card relative -mt-8 size-18 text-2xl ring-4" />
              <div className="flex flex-1 flex-wrap justify-end gap-2 pt-3">
                {s.logoAt ? <RemoveShopImageControl id={s.id} kind="LOGO" /> : null}
                {s.coverAt ? <RemoveShopImageControl id={s.id} kind="COVER" /> : null}
              </div>
            </div>
          </section>
        ) : null}
        <section className="bg-card relative overflow-x-auto rounded-xl border">
          <h2 className="border-b px-4 py-3 font-semibold">{t("products")}</h2>
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {s.products.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <span className="font-semibold">{p.title}</span>
                    <span className="text-slate block text-xs">
                      {tm(`cat.${p.category.nameKey}`)} · {p.status}
                      {p.hiddenReason ? ` · ${t("hiddenBecause", { reason: p.hiddenReason })}` : ""}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {formatLe(p.priceLe)} / {p.unit}
                  </td>
                  <td className="px-4 py-3">
                    <HideProductControl id={p.id} name={p.title} hidden={!!p.hiddenReason} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="bg-card rounded-xl border">
          <h2 className="border-b px-4 py-3 font-semibold">{t("recentOrders")}</h2>
          <ul className="divide-y text-sm">
            {s.orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                <span className="font-mono font-semibold">{o.ref}</span>
                <span className="flex-1">{o.customerName}</span>
                <span className="tabular-nums">{formatLe(o.totalLe)}</span>
                <OrderStatusBadge status={o.status} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
