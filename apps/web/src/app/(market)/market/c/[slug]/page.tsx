import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { prisma } from "@agrilink/db";
import { CategoryIcon } from "@/components/market/category-icon";
import { ResultsView } from "@/components/market/results";
import { searchProducts } from "@/server/market/catalogue";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const c = await prisma.marketCategory.findUnique({ where: { slug } });
  const t = await getTranslations("market");
  return { title: c ? t(`cat.${c.nameKey}`) : t("market") };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const category = await prisma.marketCategory.findUnique({ where: { slug } });
  if (!category) notFound();
  const t = await getTranslations("market");
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const result = await searchProducts({
    category: slug,
    district: one("district"),
    sellerKind: one("sellerKind") as "COOPERATIVE" | "AGRO_DEALER" | undefined,
    delivery: one("delivery") === "true" ? true : undefined,
    sort: (one("sort") as "new") ?? "new",
    page: one("page") ? Number(one("page")) : 1,
  });
  return (
    <>
      <h1 className="font-display text-ink mb-5 flex items-center gap-3 text-3xl font-bold">
        <span className="bg-secondary text-indigo grid size-11 place-items-center rounded-xl">
          <CategoryIcon name={category.icon} className="size-6" />
        </span>
        {t(`cat.${category.nameKey}`)}
      </h1>
      {category.restricted ? (
        <p className="text-slate mb-5 max-w-prose text-sm">{t("restrictedNote")}</p>
      ) : null}
      <ResultsView result={result} basePath={`/market/c/${slug}`} searchParams={sp} />
    </>
  );
}
