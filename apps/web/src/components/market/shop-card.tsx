import Link from "next/link";
import { useTranslations } from "next-intl";
import { MapPinIcon, TruckIcon } from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";

/** The shop's first letters on its colour: co-ops green, agro-dealers indigo. */
export function ShopMark({
  name,
  kind,
  className,
}: {
  name: string;
  kind: "COOPERATIVE" | "AGRO_DEALER";
  className?: string;
}) {
  const letters = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      className={cn(
        "font-display grid size-14 shrink-0 place-items-center rounded-xl text-xl font-bold text-white",
        kind === "COOPERATIVE" ? "bg-primary" : "bg-indigo",
        className,
      )}
      aria-hidden
    >
      {letters}
    </span>
  );
}

export function ShopCard({
  shop: s,
}: {
  shop: {
    slug: string;
    displayName: string;
    kind: "COOPERATIVE" | "AGRO_DEALER";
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
      <ShopMark name={s.displayName} kind={s.kind} />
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
