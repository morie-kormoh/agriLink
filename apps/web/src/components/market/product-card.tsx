import Link from "next/link";
import { useTranslations } from "next-intl";
import { MapPinIcon, StoreIcon, UsersIcon } from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";
import { formatLe } from "@agrilink/validation";
import type { ProductCard as Card } from "@/server/market/catalogue";
import { CategoryIcon } from "./category-icon";

type Source = { farmers?: number; districts?: string[] } | null;

/**
 * Where co-op produce came from (module 14 §7.3). The one distinctive element of the market:
 * a ticket-edged tag, like the voucher ticket, that ties a listing back to real farmers.
 */
export function ProvenanceTag({ source, className }: { source: unknown; className?: string }) {
  const t = useTranslations("market");
  const s = source as Source;
  if (!s?.farmers) return null;
  const where = s.districts?.length ? s.districts.slice(0, 2).join(", ") : null;
  return (
    <p
      className={cn(
        "bg-paddy/10 text-ink relative inline-flex items-center gap-1.5 rounded-md py-1 pr-2.5 pl-3 text-xs font-semibold",
        "before:bg-card before:absolute before:top-1/2 before:-left-1 before:size-2 before:-translate-y-1/2 before:rounded-full",
        className,
      )}
    >
      <UsersIcon className="text-paddy size-3.5" aria-hidden />
      {where
        ? t("fromFarmersIn", { count: s.farmers, where })
        : t("fromFarmers", { count: s.farmers })}
    </p>
  );
}

export function ProductPhoto({
  id,
  photoCount,
  icon,
  title,
  className,
  index = 0,
}: {
  id: string;
  photoCount: number;
  icon: string;
  title: string;
  className?: string;
  index?: number;
}) {
  if (photoCount > index)
    return (
      <img
        src={`/market/img/${id}/${index}`}
        alt={title}
        loading="lazy"
        decoding="async"
        className={cn("bg-secondary aspect-[4/3] w-full object-cover", className)}
      />
    );
  return (
    <div
      className={cn(
        "bg-secondary text-indigo/70 grid aspect-[4/3] w-full place-items-center",
        className,
      )}
      aria-hidden
    >
      <CategoryIcon name={icon} className="size-12" />
    </div>
  );
}

export function ProductCardView({ p }: { p: Card }) {
  const t = useTranslations("market");
  const out = p.stockQty.lte(0);
  return (
    <article className="group bg-card relative flex w-full flex-col overflow-hidden rounded-xl border">
      <ProductPhoto id={p.id} photoCount={p.photoCount} icon={p.category.icon} title={p.title} />
      {out ? (
        <span className="bg-ink/85 absolute top-2 left-2 rounded-full px-2.5 py-0.5 text-xs font-semibold text-white">
          {t("soldOut")}
        </span>
      ) : null}
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <h3 className="text-ink line-clamp-2 leading-snug font-semibold">
          <Link
            href={`/market/p/${p.slug}`}
            className="after:absolute after:inset-0 focus-visible:underline"
          >
            {p.title}
          </Link>
        </h3>
        <p className="font-display text-ink text-xl font-bold tabular-nums">
          {formatLe(p.priceLe)}
          <span className="text-slate font-sans text-sm font-normal"> / {p.unit}</span>
        </p>
        {p.kind === "PRODUCE" ? (
          <ProvenanceTag source={p.sourceSummary} className="self-start" />
        ) : null}
        <p className="text-slate mt-auto flex items-center gap-1 pt-1 text-xs">
          <StoreIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{p.seller.displayName}</span>
          <MapPinIcon className="ml-1 size-3.5 shrink-0" aria-hidden />
          <span className="shrink-0">{p.seller.district.name}</span>
        </p>
      </div>
    </article>
  );
}

export function ProductGrid({ items }: { items: Card[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
      {items.map((p) => (
        <li key={p.id} className="flex">
          <ProductCardView p={p} />
        </li>
      ))}
    </ul>
  );
}
