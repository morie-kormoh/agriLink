import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { OrderView } from "@/components/market/order-view";
import { AppError } from "@/server/errors";
import { getMarketUser } from "@/server/market/actor";
import { getCustomerOrder, refreshOrderPayment } from "@/server/market/orders";

type Props = {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ result?: string }>;
};

export async function generateMetadata({ params }: Props) {
  return { title: (await params).ref };
}

export default async function OrderPage({ params, searchParams }: Props) {
  const user = await getMarketUser();
  const { ref } = await params;
  if (!user) redirect(`/market/login?next=${encodeURIComponent(`/market/orders/${ref}`)}`);
  const t = await getTranslations("market");
  const { result } = await searchParams;
  // Back from TenkiPay: check the payment straight away rather than waiting for the webhook.
  if (result === "paid") await refreshOrderPayment(user, ref).catch(() => undefined);
  let data;
  try {
    data = await getCustomerOrder(user, ref);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/market/orders" className="text-primary text-sm font-semibold">
        {t("myOrders")}
      </Link>
      {result === "cancelled" && data.order.status === "PENDING_PAYMENT" ? (
        <p className="bg-gold/15 text-ink rounded-xl p-4">{t("payCancelled")}</p>
      ) : null}
      <OrderView order={data.order} checkoutUrl={data.checkoutUrl} heading="h1" />
    </div>
  );
}
