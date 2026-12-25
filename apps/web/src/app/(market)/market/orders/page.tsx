import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PackageIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { EmptyState } from "@agrilink/ui/components/blocks";
import { formatLe } from "@agrilink/validation";
import { OrderStatusBadge } from "@/components/market/order-status";
import { ProductPhoto } from "@/components/market/product-card";
import { getMarketUser } from "@/server/market/actor";
import { listCustomerOrders } from "@/server/market/orders";

export async function generateMetadata() {
  const t = await getTranslations("market");
  return { title: t("myOrders") };
}

export default async function OrdersPage() {
  const user = await getMarketUser();
  if (!user) redirect("/market/login?next=%2Fmarket%2Forders");
  const t = await getTranslations("market");
  const orders = await listCustomerOrders(user);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="font-display text-ink text-3xl font-bold">{t("myOrders")}</h1>
      {orders.length ? (
        <ul className="bg-card divide-y rounded-xl border">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={`/market/orders/${o.ref}`}
                className="hover:bg-secondary/50 flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-4"
              >
                {o.items[0] ? (
                  <ProductPhoto
                    id={o.items[0].productId}
                    photoCount={o.items[0].product.photoCount}
                    icon={o.items[0].product.category.icon}
                    title={o.items[0].title}
                    className="w-14 shrink-0 rounded-lg"
                  />
                ) : null}
                <span className="min-w-0 flex-1 basis-40">
                  <span className="text-ink block font-semibold">
                    <span className="font-mono">{o.ref}</span> · {o.seller.displayName}
                  </span>
                  <span className="text-slate block truncate text-sm">
                    {o.items.map((i) => i.title).join(", ")} ·{" "}
                    {o.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{formatLe(o.totalLe)}</span>
                <OrderStatusBadge status={o.status} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={PackageIcon}
          title={t("noOrders")}
          action={
            <Button asChild>
              <Link href="/market">{t("startShopping")}</Link>
            </Button>
          }
        />
      )}
    </div>
  );
}
