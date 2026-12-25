"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckIcon, Loader2Icon, StoreIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";
import { formatLe } from "@agrilink/validation";
import { addOrderItemToShopAction } from "@/app/actions/market";

/** Agro-dealer: one line of a completed co-op order → stock in the dealer's own shop. */
export function AddToShop(p: {
  orderRef: string;
  itemId: string;
  title: string;
  qty: string;
  unit: string;
  boughtAt: string;
  done: boolean;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const [price, setPrice] = useState("");
  const [productId, setProductId] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <p>
        <span className="text-ink font-semibold">{p.title}</span>
        <span className="text-slate block text-sm">
          {t("resaleBought", { qty: p.qty, unit: p.unit, price: formatLe(p.boughtAt) })}
        </span>
      </p>
      {p.done || productId ? (
        <p className="text-slate flex flex-wrap items-center gap-2 text-sm">
          <CheckIcon className="size-4" aria-hidden /> {t("resaleAdded")}
          <Link
            href={productId ? `/dealer/market/products/${productId}` : "/dealer/market/products"}
            className="text-primary font-semibold"
          >
            {t("resaleOpen")}
          </Link>
        </p>
      ) : (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await addOrderItemToShopAction({
                orderRef: p.orderRef,
                itemId: p.itemId,
                priceLe: price,
              });
              if (!r.ok) toast.error(Object.values(r.fieldErrors ?? {})[0]?.[0] ?? r.error);
              else setProductId(r.data.productId);
              router.refresh();
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`rp-${p.itemId}`}>{t("resalePrice", { unit: p.unit })}</Label>
            <Input
              id={`rp-${p.itemId}`}
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
          </div>
          <Button type="submit" className="min-h-11" disabled={pending || !price.trim()}>
            {pending ? <Loader2Icon className="animate-spin" /> : <StoreIcon />} {t("resaleAdd")}
          </Button>
        </form>
      )}
    </div>
  );
}
