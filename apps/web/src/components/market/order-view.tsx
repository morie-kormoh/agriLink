import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MapPinIcon, PhoneIcon, StoreIcon, TruckIcon } from "lucide-react";
import { formatLe, formatSlPhone } from "@agrilink/validation";
import type { FullOrder } from "@/server/market/orders";
import { paymentMode } from "@/server/payments/adapters";
import { CancelOrderButton, PayOrder, ResendCodeButton } from "./order-client";
import { OrderStatusBadge } from "./order-status";
import { Steps } from "./steps";

/** How far the order is on the way to the customer (not shown for unpaid or cancelled orders). */
const PROGRESS: Partial<Record<FullOrder["status"], number>> = {
  PLACED: 0,
  PAID: 0,
  PREPARING: 1,
  READY: 2,
  COMPLETED: 3,
};

const DATE: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
};

/** One order as the customer sees it: what to do next first, then details. */
export async function OrderView({
  order: o,
  checkoutUrl,
  heading = "h2",
}: {
  order: FullOrder;
  checkoutUrl: string | null;
  heading?: "h1" | "h2";
}) {
  const t = await getTranslations("market");
  const H = heading;
  const progress = PROGRESS[o.status];
  const simulated = paymentMode() === "mock";
  const hasCode = ["PAID", "PLACED", "PREPARING", "READY"].includes(o.status);
  const canCancel = ["PENDING_PAYMENT", "PLACED", "PAID"].includes(o.status);
  return (
    <article className="bg-card overflow-hidden rounded-xl border" aria-labelledby={`h-${o.ref}`}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
        <div>
          <H id={`h-${o.ref}`} className="font-display text-ink text-xl font-bold">
            <span className="font-mono">{o.ref}</span>
          </H>
          <p className="text-slate flex items-center gap-1.5 text-sm">
            <StoreIcon className="size-4" aria-hidden />
            <Link href={`/market/s/${o.seller.slug}`} className="hover:underline">
              {o.seller.displayName}
            </Link>
          </p>
        </div>
        <OrderStatusBadge status={o.status} />
      </header>

      <div className="space-y-5 p-5">
        {progress != null ? (
          <Steps
            steps={[
              t("trackOrdered"),
              t("status.PREPARING"),
              t("status.READY"),
              t("status.COMPLETED"),
            ]}
            at={progress}
            label={t("trackLabel")}
          />
        ) : null}
        {o.status === "PENDING_PAYMENT" ? (
          <div className="bg-gold/15 space-y-3 rounded-xl p-4">
            <p className="text-ink font-semibold">
              {t("payWithin", {
                time: o.holdExpiresAt
                  ? o.holdExpiresAt.toLocaleTimeString("en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "",
              })}
            </p>
            <PayOrder
              orderRef={o.ref}
              checkoutUrl={checkoutUrl}
              simulated={simulated}
              amount={formatLe(o.totalLe)}
            />
          </div>
        ) : null}
        {hasCode ? (
          <div className="bg-paddy/10 space-y-3 rounded-xl p-4">
            <p className="text-ink font-semibold">
              {o.fulfilment === "DELIVERY" ? t("codeNoteDelivery") : t("codeNotePickup")}
            </p>
            <ResendCodeButton orderRef={o.ref} />
          </div>
        ) : null}
        {o.flagged ? (
          <p className="bg-kola/10 text-ink rounded-xl p-4 font-semibold">
            {t("refundDueCustomer")}
          </p>
        ) : null}
        {o.cancelReason && o.status !== "COMPLETED" ? (
          <p className="text-slate text-sm">{t("cancelReason", { reason: o.cancelReason })}</p>
        ) : null}

        <table className="w-full text-sm">
          <caption className="sr-only">{t("items")}</caption>
          <tbody className="divide-y">
            {o.items.map((i) => (
              <tr key={i.id}>
                <td className="py-2 pr-2">
                  <span className="text-ink font-semibold">{i.title}</span>
                  <span className="text-slate block">
                    {i.qty.toString()} {i.unit} × {formatLe(i.priceLe)}
                  </span>
                </td>
                <td className="py-2 text-right tabular-nums">{formatLe(i.totalLe)}</td>
              </tr>
            ))}
            {o.deliveryFeeLe.gt(0) ? (
              <tr>
                <td className="text-slate py-2">{t("deliveryFeeLabel")}</td>
                <td className="py-2 text-right tabular-nums">{formatLe(o.deliveryFeeLe)}</td>
              </tr>
            ) : null}
            <tr>
              <td className="text-ink py-2 font-semibold">{t("total")}</td>
              <td className="font-display text-ink py-2 text-right text-lg font-bold tabular-nums">
                {formatLe(o.totalLe)}
              </td>
            </tr>
          </tbody>
        </table>

        <ul className="text-slate space-y-1.5 text-sm">
          {o.fulfilment === "DELIVERY" ? (
            <li className="flex gap-2">
              <TruckIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t("deliverTo", { address: o.deliveryAddress ?? "" })}
            </li>
          ) : (
            <li className="flex gap-2">
              <MapPinIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t("pickupAt", { address: o.seller.pickupAddress, district: o.seller.district.name })}
              {o.seller.pickupHours ? ` · ${o.seller.pickupHours}` : ""}
            </li>
          )}
          <li className="flex gap-2">
            <PhoneIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <a href={`tel:${o.seller.phone}`} className="text-ink underline">
              {formatSlPhone(o.seller.phone)}
            </a>
          </li>
        </ul>

        <details className="text-sm">
          <summary className="text-primary cursor-pointer font-semibold">{t("history")}</summary>
          <ol className="mt-2 space-y-1 border-l-2 pl-4">
            {o.events.map((e) => (
              <li key={e.id}>
                <span className="text-ink font-semibold">{t(`status.${e.status}`)}</span>
                <span className="text-slate"> · {e.createdAt.toLocaleString("en-GB", DATE)}</span>
              </li>
            ))}
          </ol>
        </details>

        {canCancel ? <CancelOrderButton orderRef={o.ref} /> : null}
      </div>
    </article>
  );
}
