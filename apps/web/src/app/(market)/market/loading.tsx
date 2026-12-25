import { getTranslations } from "next-intl/server";
import { Skeleton } from "@agrilink/ui/components/misc";

/** Shown while a market page loads: a title and a product grid. */
export default async function MarketLoading() {
  const t = await getTranslations("market");
  return (
    <div className="space-y-6" role="status">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-9 w-56" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="aspect-square w-full rounded-xl" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-2/5" />
          </div>
        ))}
      </div>
    </div>
  );
}
