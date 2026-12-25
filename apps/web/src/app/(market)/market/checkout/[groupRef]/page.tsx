import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CheckCircle2Icon } from "lucide-react";
import { OrderView } from "@/components/market/order-view";
import { CheckoutSteps } from "@/components/market/steps";
import { AppError } from "@/server/errors";
import { getMarketUser } from "@/server/market/actor";
import { getCheckoutGroup } from "@/server/market/orders";

export async function generateMetadata() {
  const t = await getTranslations("market");
  return { title: t("payTitle") };
}

/** After "Place order": each order with its next step (pay, or wait for the seller). */
export default async function CheckoutGroupPage({
  params,
}: {
  params: Promise<{ groupRef: string }>;
}) {
  const user = await getMarketUser();
  if (!user) redirect("/market/login");
  const { groupRef } = await params;
  const t = await getTranslations("market");
  let group;
  try {
    group = await getCheckoutGroup(user, groupRef);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const waiting = group.filter((g) => g.order.status === "PENDING_PAYMENT").length;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <CheckoutSteps at={2} />
      <div className="space-y-2">
        <h1 className="font-display text-ink flex items-center gap-2 text-3xl font-bold">
          {waiting ? null : <CheckCircle2Icon className="text-primary size-8" aria-hidden />}
          {waiting ? t("payTitle") : t("ordersPlaced")}
        </h1>
        <p className="text-slate">
          {waiting ? t("payIntro", { count: waiting }) : t("ordersPlacedBody")}
        </p>
      </div>
      {group.map(({ order, checkoutUrl }) => (
        <OrderView key={order.id} order={order} checkoutUrl={checkoutUrl} />
      ))}
      <Link href="/market/orders" className="text-primary inline-block font-semibold">
        {t("myOrders")}
      </Link>
    </div>
  );
}
