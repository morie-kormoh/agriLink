import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@agrilink/ui/lib/utils";
import type { ProductCard as Card } from "@/server/market/catalogue";
import { ProductCardView } from "./product-card";
import { ScrollRow } from "./scroll-row";

/** A titled row of products that scrolls sideways (swipe on phones, arrows on desktop). */
export async function Shelf({
  title,
  body,
  href,
  items,
  large,
}: {
  title: string;
  body?: string;
  href?: string;
  items: Card[];
  /** On the site's home page, where the other titles are bigger */
  large?: boolean;
}) {
  if (!items.length) return null;
  const t = await getTranslations("market");
  return (
    <section>
      <ScrollRow
        prev={t("scrollPrev")}
        next={t("scrollNext")}
        heading={
          <>
            <h2
              className={cn(
                "font-display text-ink font-bold",
                large ? "text-3xl" : "text-xl sm:text-2xl",
              )}
            >
              {title}
            </h2>
            {body ? (
              <p className={cn("text-slate", large ? "mt-2 mb-3" : "text-sm")}>{body}</p>
            ) : null}
          </>
        }
        link={
          href ? (
            <Link href={href} className="text-primary text-sm font-semibold hover:underline">
              {t("seeAll")}
            </Link>
          ) : null
        }
      >
        {items.map((p) => (
          <li key={p.id} className="flex w-[44%] max-w-56 shrink-0 snap-start sm:w-52">
            <ProductCardView p={p} />
          </li>
        ))}
      </ScrollRow>
    </section>
  );
}
