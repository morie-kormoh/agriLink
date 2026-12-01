"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2Icon, MinusIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { toast } from "@agrilink/ui/components/sonner";
import { formatLe } from "@agrilink/validation";
import {
  acceptCartPriceAction,
  removeFromCartAction,
  setCartQtyAction,
} from "@/app/actions/market";

const round = (n: number) => Math.round(n * 100) / 100;

export function CartLineControls({
  productId,
  qty,
  minOrderQty,
  stepQty,
  stockQty,
  unit,
  unavailable,
}: {
  productId: string;
  qty: number;
  minOrderQty: number;
  stepQty: number;
  stockQty: number;
  unit: string;
  unavailable: boolean;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (next: number) =>
    start(async () => {
      const r = await setCartQtyAction({ productId, qty: next });
      if (!r.ok) toast.error(r.error);
      router.refresh();
    });
  const remove = () =>
    start(async () => {
      const r = await removeFromCartAction(productId);
      if (!r.ok) toast.error(r.error);
      router.refresh();
    });
  return (
    <div className="flex items-center gap-2">
      {!unavailable ? (
        <div
          className="flex items-center rounded-xl border"
          role="group"
          aria-label={t("quantity")}
        >
          <button
            type="button"
            className="hover:bg-secondary grid size-11 place-items-center rounded-l-xl disabled:opacity-40"
            onClick={() => set(Math.max(minOrderQty, round(qty - stepQty)))}
            disabled={pending || qty <= minOrderQty}
            aria-label={t("less")}
          >
            <MinusIcon className="size-4" />
          </button>
          <output className="min-w-12 text-center font-bold tabular-nums">
            {pending ? <Loader2Icon className="mx-auto size-4 animate-spin" /> : qty}
          </output>
          <button
            type="button"
            className="hover:bg-secondary grid size-11 place-items-center rounded-r-xl disabled:opacity-40"
            onClick={() => set(Math.min(stockQty, round(qty + stepQty)))}
            disabled={pending || round(qty + stepQty) > stockQty}
            aria-label={t("more")}
          >
            <PlusIcon className="size-4" />
          </button>
        </div>
      ) : null}
      <span className="text-slate text-sm">{unit}</span>
      <Button
        variant="ghost"
        size="icon"
        className="size-11"
        onClick={remove}
        disabled={pending}
        aria-label={t("remove")}
      >
        <Trash2Icon />
      </Button>
    </div>
  );
}

export function AcceptPrice({
  productId,
  oldLe,
  newLe,
}: {
  productId: string;
  oldLe: string;
  newLe: string;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <p className="bg-gold/20 text-ink flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm">
      {t("priceChanged", { old: formatLe(oldLe), new: formatLe(newLe) })}
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await acceptCartPriceAction(productId);
            router.refresh();
          })
        }
      >
        {t("acceptPrice")}
      </Button>
    </p>
  );
}
