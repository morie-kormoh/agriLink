"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckIcon, Loader2Icon, PlusIcon } from "lucide-react";
import { toast } from "@agrilink/ui/components/sonner";
import { addToCartAction } from "@/app/actions/market";

/** On a product card: puts the smallest order in the cart without leaving the page. */
export function QuickAdd({
  productId,
  title,
  qty,
}: {
  productId: string;
  title: string;
  qty: number;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const [added, setAdded] = useState(false);
  const [pending, start] = useTransition();
  const Icon = pending ? Loader2Icon : added ? CheckIcon : PlusIcon;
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
    <button
      type="button"
      disabled={pending}
      aria-label={t("quickAdd", { title })}
      onClick={add}
      className="bg-primary text-primary-foreground relative z-10 grid size-11 shrink-0 place-items-center rounded-full transition-[filter] hover:brightness-110 disabled:opacity-70"
    >
      <Icon className={pending ? "size-5 animate-spin" : "size-5"} />
    </button>
  );
}
