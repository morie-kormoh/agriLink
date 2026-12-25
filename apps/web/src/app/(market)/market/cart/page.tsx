import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { KeyRoundIcon, ShoppingBasketIcon, SmartphoneIcon, StoreIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { EmptyState } from "@agrilink/ui/components/blocks";
import { formatLe } from "@agrilink/validation";
import { AcceptPrice, CartLineControls } from "@/components/market/cart-client";
import { OfflineCart } from "@/components/market/offline-cart";
import { ProductPhoto } from "@/components/market/product-card";
import { CheckoutSteps } from "@/components/market/steps";
import { currentCartOwner, getMarketUser } from "@/server/market/actor";
import { getCart } from "@/server/market/cart";

export async function generateMetadata() {
  const t = await getTranslations("market");
  return { title: t("cart") };
}

export default async function CartPage() {
  const t = await getTranslations("market");
  const [owner, user] = await Promise.all([currentCartOwner(), getMarketUser()]);
  const cart = await getCart(owner);
  if (!cart.count)
    return (
      <EmptyState
        icon={ShoppingBasketIcon}
        title={t("cartEmpty")}
        description={t("cartEmptyHint")}
        action={
          <Button asChild>
            <Link href="/market">{t("keepShopping")}</Link>
          </Button>
        }
      />
    );
  const checkoutHref = user ? "/market/checkout" : "/market/login?next=%2Fmarket%2Fcheckout";
  return (
    <>
      <CheckoutSteps at={0} />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:gap-8">
        <div className="space-y-4">
          <h1 className="font-display text-ink text-3xl font-bold">{t("cart")}</h1>
          <OfflineCart
            version={cart.groups
              .flatMap((g) => g.lines.map((l) => `${l.productId}:${l.qty}:${l.priceLe}`))
              .join()}
          />
          {cart.groups.length > 1 ? (
            <p className="text-slate text-sm">{t("splitNote", { count: cart.groups.length })}</p>
          ) : null}
          {cart.groups.map((g) => (
            <section
              key={g.seller.id}
              className="bg-card overflow-hidden rounded-xl border"
              aria-labelledby={`s-${g.seller.id}`}
            >
              <header className="bg-secondary/60 flex items-center justify-between gap-2 px-4 py-3">
                <h2 id={`s-${g.seller.id}`} className="flex items-center gap-2 font-semibold">
                  <StoreIcon className="text-indigo size-5" aria-hidden />
                  <Link href={`/market/s/${g.seller.slug}`} className="hover:underline">
                    {g.seller.displayName}
                  </Link>
                </h2>
                <span className="text-sm tabular-nums">{formatLe(g.subtotalLe)}</span>
              </header>
              <ul className="divide-y">
                {g.lines.map((l) => (
                  <li key={l.productId} className="flex gap-3 p-4">
                    <ProductPhoto
                      id={l.productId}
                      photoCount={l.photoCount}
                      icon={l.icon}
                      title={l.title}
                      className="w-20 shrink-0 self-start rounded-lg sm:w-24"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <Link
                          href={`/market/p/${l.slug}`}
                          className="text-ink font-semibold hover:underline"
                        >
                          {l.title}
                        </Link>
                        <span className="font-semibold tabular-nums">{formatLe(l.totalLe)}</span>
                      </div>
                      <p className="text-slate text-sm tabular-nums">
                        {formatLe(l.priceLe)} / {l.unit}
                      </p>
                      {l.problem === "UNAVAILABLE" ? (
                        <p className="text-kola text-sm font-semibold">{t("lineUnavailable")}</p>
                      ) : null}
                      {l.problem === "NOT_ENOUGH_STOCK" ? (
                        <p className="text-kola text-sm font-semibold">
                          {t("lineNotEnough", { qty: l.stockQty.toString(), unit: l.unit })}
                        </p>
                      ) : null}
                      {l.problem === "QTY_RULE" ? (
                        <p className="text-kola text-sm font-semibold">
                          {t("lineQtyRule", {
                            min: l.minOrderQty.toString(),
                            step: l.stepQty.toString(),
                            unit: l.unit,
                          })}
                        </p>
                      ) : null}
                      {l.problem === "PRICE_CHANGED" ? (
                        <AcceptPrice
                          productId={l.productId}
                          oldLe={l.cartPriceLe.toFixed(2)}
                          newLe={l.priceLe.toFixed(2)}
                        />
                      ) : null}
                      <CartLineControls
                        productId={l.productId}
                        qty={Number(l.qty)}
                        minOrderQty={Number(l.minOrderQty)}
                        stepQty={Number(l.stepQty)}
                        stockQty={Number(l.stockQty)}
                        unit={l.unit}
                        unavailable={l.problem === "UNAVAILABLE"}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <aside className="bg-card h-fit space-y-4 rounded-xl border p-5 lg:sticky lg:top-34">
          <h2 className="font-display text-ink text-xl font-semibold">{t("orderSummary")}</h2>
          {cart.groups.length > 1 ? (
            <dl className="text-slate space-y-1.5 text-sm">
              {cart.groups.map((g) => (
                <div key={g.seller.id} className="flex justify-between gap-3">
                  <dt className="truncate">{g.seller.displayName}</dt>
                  <dd className="text-ink tabular-nums">{formatLe(g.subtotalLe)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className="flex items-baseline justify-between border-t pt-4">
            <span className="text-ink font-semibold">{t("subtotal")}</span>
            <span className="font-display text-ink text-2xl font-bold tabular-nums">
              {formatLe(cart.totalLe)}
            </span>
          </div>
          <p className="text-slate text-sm">{t("feesAtCheckout")}</p>
          {cart.ready ? (
            <Button size="lg" className="min-h-12 w-full" asChild>
              <Link href={checkoutHref}>{user ? t("checkout") : t("signInToCheckout")}</Link>
            </Button>
          ) : (
            <p className="text-kola text-sm font-semibold">{t("fixCart")}</p>
          )}
          <Link href="/market" className="text-primary block text-center text-sm font-semibold">
            {t("keepShopping")}
          </Link>
          <ul className="text-slate space-y-2 border-t pt-4 text-sm">
            <li className="flex gap-2">
              <SmartphoneIcon className="text-primary size-5 shrink-0" aria-hidden />
              {t("trustPayBody")}
            </li>
            <li className="flex gap-2">
              <KeyRoundIcon className="text-primary size-5 shrink-0" aria-hidden />
              {t("trustCodeBody")}
            </li>
          </ul>
        </aside>
      </div>
    </>
  );
}
