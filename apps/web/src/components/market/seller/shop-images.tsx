"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ImagePlusIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { toast } from "@agrilink/ui/components/sonner";
import { removeShopImageAction, setShopImageAction } from "@/app/actions/market";
import { type ShopLook, ShopCover, ShopMark } from "@/components/market/shop-card";
import { cropImage } from "@/lib/image";

const SHAPE = { LOGO: { w: 400, h: 400 }, COVER: { w: 1600, h: 400 } };

function ImageButtons({ kind, has }: { kind: "LOGO" | "COVER"; has: boolean }) {
  const t = useTranslations("market.seller");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-label={t(`choose_${kind}`)}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          start(async () => {
            let url: string;
            try {
              url = await cropImage(file, SHAPE[kind].w, SHAPE[kind].h);
            } catch {
              toast.error(t("photoUnreadable"));
              return;
            }
            const r = await setShopImageAction(kind, url);
            if (!r.ok) toast.error(r.error);
            else toast.success(t("saved"));
            router.refresh();
          });
        }}
      />
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() => input.current?.click()}
      >
        {pending ? <Loader2Icon className="animate-spin" /> : <ImagePlusIcon />}
        {t(has ? `change_${kind}` : `add_${kind}`)}
      </Button>
      {has ? (
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          aria-label={t(`remove_${kind}`)}
          onClick={() =>
            start(async () => {
              const r = await removeShopImageAction(kind);
              if (!r.ok) toast.error(r.error);
              router.refresh();
            })
          }
        >
          <Trash2Icon />
        </Button>
      ) : null}
    </div>
  );
}

/** Logo and cover, shown the way customers see them. */
export function ShopImages({ shop }: { shop: ShopLook }) {
  const t = useTranslations("market.seller");
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border">
        <ShopCover shop={shop} />
        <div className="flex items-end gap-3 px-4 pb-4">
          <ShopMark shop={shop} className="ring-card relative -mt-8 size-18 text-2xl ring-4" />
          <span className="text-ink min-w-0 truncate font-semibold">{shop.displayName}</span>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {(["LOGO", "COVER"] as const).map((kind) => (
          <div key={kind} className="space-y-2">
            <p className="text-slate text-sm">{t(`hint_${kind}`)}</p>
            <ImageButtons kind={kind} has={!!(kind === "LOGO" ? shop.logoAt : shop.coverAt)} />
          </div>
        ))}
      </div>
    </div>
  );
}
