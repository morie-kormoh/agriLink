import { Fragment } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRightIcon } from "lucide-react";

/** Market › Category › … : the last one is where you are. */
export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  const t = useTranslations("market");
  return (
    <nav
      aria-label={t("breadcrumb")}
      className="text-slate mb-3 flex min-w-0 items-center gap-1 text-sm lg:mb-4"
    >
      {[{ label: t("market"), href: "/market" }, ...items].map((c, i) => (
        <Fragment key={c.label}>
          {i ? <ChevronRightIcon className="size-4 shrink-0" aria-hidden /> : null}
          {"href" in c && c.href ? (
            <Link href={c.href} className="hover:text-ink shrink-0 hover:underline">
              {c.label}
            </Link>
          ) : (
            <span className="text-ink truncate" aria-current="page">
              {c.label}
            </span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
