import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { OrderView } from "@/components/market/order-view";
import { AddToShop } from "@/components/market/add-to-shop";
import { AppError } from "@/server/errors";
import { getMarketUser, marketActor } from "@/server/market/actor";
import { resaleItems } from "@/server/market/resale";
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
  const resale = user.canBuyForOrg ? await resaleItems(marketActor(user), ref) : [];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/market/orders" className="text-primary text-sm font-semibold">
        {t("myOrders")}
      </Link>
      {result === "cancelled" && data.order.status === "PENDING_PAYMENT" ? (
        <p className="bg-gold/15 text-ink rounded-xl p-4">{t("payCancelled")}</p>
      ) : null}
      <OrderView order={data.order} checkoutUrl={data.checkoutUrl} heading="h1" />
      {resale.length ? (
        <section className="bg-card space-y-4 rounded-xl border p-5" aria-labelledby="resale-h">
          <div>
            <h2 id="resale-h" className="font-display text-ink text-xl font-semibold">
              {t("resaleTitle")}
            </h2>
            <p className="text-slate text-sm">{t("resaleHint")}</p>
          </div>
          <ul className="space-y-4">
            {resale.map((i) => (
              <li key={i.id}>
                <AddToShop
                  orderRef={ref}
                  itemId={i.id}
                  title={i.title}
                  qty={i.qty.toString()}
                  unit={i.unit}
                  boughtAt={i.priceLe.toFixed(2)}
                  done={!!i.restockedAt}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
