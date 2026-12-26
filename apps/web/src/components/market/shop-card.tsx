import Link from "next/link";
import { useTranslations } from "next-intl";
import { MapPinIcon, TruckIcon } from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";

export interface ShopLook {
  id: string;
  displayName: string;
  kind: "COOPERATIVE" | "AGRO_DEALER";
  logoAt?: Date | null;
  coverAt?: Date | null;
}

const imageUrl = (id: string, kind: "logo" | "cover", at: Date) =>
  `/market/img/shop/${id}/${kind}?v=${at.getTime()}`;

/** The shop's logo, or its first letters on its colour: co-ops green, agro-dealers indigo. */
export function ShopMark({ shop: s, className }: { shop: ShopLook; className?: string }) {
  const cls = cn("size-14 shrink-0 rounded-xl", className);
  if (s.logoAt)
    return (
      <img
        src={imageUrl(s.id, "logo", s.logoAt)}
        alt=""
        decoding="async"
        className={cn("bg-card object-cover", cls)}
      />
    );
  const letters = s.displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      className={cn(
        "font-display grid place-items-center text-xl font-bold text-white",
        s.kind === "COOPERATIVE" ? "bg-primary" : "bg-indigo",
        cls,
      )}
      aria-hidden
    >
      {letters}
    </span>
  );
}

/** The shop's cover, or the gara pattern on its colour. */
export function ShopCover({ shop: s }: { shop: ShopLook }) {
  if (s.coverAt)
    return (
      <img
        src={imageUrl(s.id, "cover", s.coverAt)}
        alt=""
        decoding="async"
        className="bg-secondary aspect-[4/1] w-full object-cover"
      />
    );
  return (
    <div
      className={cn("gara h-20 sm:h-28", s.kind === "COOPERATIVE" ? "bg-primary" : "bg-indigo")}
    />
  );
}

export function ShopCard({
  shop: s,
}: {
  shop: ShopLook & {
    slug: string;
    deliversTo: string[];
    district: { name: string };
    products: number;
  };
}) {
  const t = useTranslations("market");
  return (
    <Link
      href={`/market/s/${s.slug}`}
      className="bg-card hover:border-primary flex h-full items-center gap-4 rounded-xl border p-4 transition-colors"
    >
      <ShopMark shop={s} />
      <span className="min-w-0 text-sm">
        <span className="text-ink block truncate text-base font-semibold">{s.displayName}</span>
        <span className="text-slate block">
          {t(`kind.${s.kind}`)} · {t("productsCount", { count: s.products })}
        </span>
        <span className="text-slate flex items-center gap-1">
          {s.deliversTo.length ? (
            <TruckIcon className="size-4 shrink-0" aria-hidden />
          ) : (
            <MapPinIcon className="size-4 shrink-0" aria-hidden />
          )}
          <span className="truncate">
            {s.district.name} · {s.deliversTo.length ? t("delivers") : t("pickupOnly")}
          </span>
        </span>
      </span>
    </Link>
  );
}
