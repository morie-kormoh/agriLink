"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  BellIcon,
  CheckIcon,
  Loader2Icon,
  MinusIcon,
  PlusIcon,
  ShoppingBasketIcon,
} from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { toast } from "@agrilink/ui/components/sonner";
import { formatLe } from "@agrilink/validation";
import { addToCartAction, requestStockAlertAction } from "@/app/actions/market";

function round(n: number) {
  return Math.round(n * 100) / 100;
}

/** Sold out: offer one SMS when the product is back. */
function SoldOut({
  productId,
  signInHref,
  alertSet,
}: {
  productId: string;
  signInHref: string | null;
  alertSet: boolean;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const [done, setDone] = useState(alertSet);
  const [pending, start] = useTransition();
  return (
    <div className="bg-secondary space-y-3 rounded-xl p-4">
      <p className="text-ink font-semibold">{t("soldOutLong")}</p>
      {done ? (
        <p className="text-slate flex items-center gap-2 text-sm" role="status">
          <CheckIcon className="size-4" aria-hidden /> {t("notifySet")}
        </p>
      ) : signInHref ? (
        <Button variant="outline" className="min-h-12" asChild>
          <Link href={signInHref}>
            <BellIcon /> {t("notifyMe")}
          </Link>
        </Button>
      ) : (
        <Button
          variant="outline"
          className="min-h-12"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await requestStockAlertAction(productId);
              if (r.ok) setDone(true);
              else {
                toast.error(r.error);
                router.refresh();
              }
            })
          }
        >
          {pending ? <Loader2Icon className="animate-spin" /> : <BellIcon />} {t("notifyMe")}
        </Button>
      )}
    </div>
  );
}

/** Quantity stepper that respects minimum and step (e.g. whole bags), then "Add to cart". */
export function AddToCart({
  productId,
  unit,
  priceLe,
  minOrderQty,
  stepQty,
  stockQty,
  signInHref,
  alertSet,
}: {
  productId: string;
  unit: string;
  priceLe: string;
  minOrderQty: number;
  stepQty: number;
  stockQty: number;
  /** Set when the visitor must sign in before asking for a message */
  signInHref: string | null;
  /** Already asked to be told when it is back */
  alertSet: boolean;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const [qty, setQty] = useState(minOrderQty);
  const [added, setAdded] = useState(false);
  const [pending, start] = useTransition();
  const out = stockQty < minOrderQty;
  const max = stockQty;

  if (out) return <SoldOut productId={productId} signInHref={signInHref} alertSet={alertSet} />;

  const add = () =>
    start(async () => {
      const r = await addToCartAction({ productId, qty });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setAdded(true);
      toast.success(t("addedToCart"), {
        action: { label: t("viewCart"), onClick: () => router.push("/market/cart") },
      });
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span id="qty-label" className="text-slate text-sm">
          {t("quantity")}
        </span>
        <div
          className="flex items-center rounded-xl border"
          role="group"
          aria-labelledby="qty-label"
        >
          <button
            type="button"
            className="hover:bg-secondary grid size-12 place-items-center rounded-l-xl disabled:opacity-40"
            onClick={() => setQty((q) => Math.max(minOrderQty, round(q - stepQty)))}
            disabled={qty <= minOrderQty}
            aria-label={t("less")}
          >
            <MinusIcon className="size-5" />
          </button>
          <output
            className="min-w-16 text-center text-lg font-bold tabular-nums"
            aria-live="polite"
          >
            {qty}
          </output>
          <button
            type="button"
            className="hover:bg-secondary grid size-12 place-items-center rounded-r-xl disabled:opacity-40"
            onClick={() => setQty((q) => Math.min(max, round(q + stepQty)))}
            disabled={round(qty + stepQty) > max}
            aria-label={t("more")}
          >
            <PlusIcon className="size-5" />
          </button>
        </div>
        <span className="text-slate text-sm">{unit}</span>
      </div>
      <p className="text-slate text-sm">
        {t("lineTotal")}{" "}
        <span className="text-ink font-semibold tabular-nums">
          {formatLe(Number(priceLe) * qty)}
        </span>
        {" · "}
        {t("inStock", { qty: stockQty, unit })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="lg" className="min-h-12 flex-1 sm:flex-none" onClick={add} disabled={pending}>
          {pending ? (
            <Loader2Icon className="animate-spin" />
          ) : added ? (
            <CheckIcon />
          ) : (
            <ShoppingBasketIcon />
          )}
          {t("addToCart")}
        </Button>
        {added ? (
          <Button size="lg" variant="outline" className="min-h-12" asChild>
            <Link href="/market/cart">{t("viewCart")}</Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
