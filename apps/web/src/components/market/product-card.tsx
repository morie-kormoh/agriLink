import Link from "next/link";
import { useTranslations } from "next-intl";
import { StoreIcon, TruckIcon, UsersIcon } from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";
import { formatLe } from "@agrilink/validation";
import type { ProductCard as Card } from "@/server/market/catalogue";
import { ProductArt } from "./product-art";
import { QuickAdd } from "./quick-add";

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
      <UsersIcon className="text-paddy size-3.5 shrink-0" aria-hidden />
      {where
        ? t("fromFarmersIn", { count: s.farmers, where })
        : t("fromFarmers", { count: s.farmers })}
    </p>
  );
}

/** The seller's photo, or a drawn packshot of the category when there is none. */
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
        className={cn("bg-secondary aspect-square w-full object-cover", className)}
      />
    );
  return <ProductArt icon={icon} title={title} className={className} />;
}

/** "Only n left" from this many order steps (bags, or lots of loose kilos) down. */
const LOW_STEPS = 10;

function Flag({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "absolute top-2 left-2 rounded-md px-2 py-0.5 text-xs leading-5 font-semibold",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function ProductCardView({ p }: { p: Card }) {
  const t = useTranslations("market");
  const out = p.stockQty.lt(p.minOrderQty);
  const low = p.stockQty.lte(p.stepQty.times(LOW_STEPS));
  return (
    <article className="group bg-card relative flex w-full flex-col overflow-hidden rounded-xl border transition-shadow hover:shadow-md">
      <div className="relative overflow-hidden">
        <ProductPhoto
          id={p.id}
          photoCount={p.photoCount}
          icon={p.category.icon}
          title={p.title}
          className={cn(
            "transition-transform duration-300 group-hover:scale-[1.04] motion-reduce:transition-none",
            out && "opacity-55",
          )}
        />
        {out ? (
          <Flag className="bg-ink/85 text-white">{t("soldOut")}</Flag>
        ) : low ? (
          <Flag className="bg-gold text-ink">{t("onlyLeft", { qty: p.stockQty.toString() })}</Flag>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="text-ink line-clamp-2 text-[0.95rem] leading-snug font-semibold">
          <Link
            href={`/market/p/${p.slug}`}
            className="group-hover:text-primary after:absolute after:inset-0 focus-visible:underline"
          >
            {p.title}
          </Link>
        </h3>
        <p className="text-slate flex min-w-0 items-center gap-1 text-xs">
          <StoreIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            {p.seller.displayName}, {p.seller.district.name}
          </span>
        </p>
        {p.kind === "PRODUCE" ? (
          <ProvenanceTag
            source={p.sourceSummary}
            className="mt-0.5 self-start leading-tight max-sm:pl-2.5 max-sm:[&_svg]:hidden"
          />
        ) : null}
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <div className="min-w-0">
            <p className="font-display text-ink text-xl leading-tight font-bold tabular-nums">
              {formatLe(p.priceLe)}
            </p>
            <p className="text-slate truncate text-xs">/ {p.unit}</p>
          </div>
          {out ? null : (
            <QuickAdd productId={p.id} title={p.title} qty={p.minOrderQty.toNumber()} />
          )}
        </div>
        {p.seller.deliversTo.length ? (
          <p className="text-teal flex items-center gap-1 text-xs font-semibold">
            <TruckIcon className="size-3.5" aria-hidden /> {t("delivers")}
          </p>
        ) : null}
      </div>
    </article>
  );
}

export function ProductGrid({ items, className }: { items: Card[]; className?: string }) {
  return (
    <ul className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4", className)}>
      {items.map((p) => (
        <li key={p.id} className="flex min-w-0">
          <ProductCardView p={p} />
        </li>
      ))}
    </ul>
  );
}
