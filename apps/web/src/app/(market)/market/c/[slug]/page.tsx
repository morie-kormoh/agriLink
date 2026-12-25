import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { prisma } from "@agrilink/db";
import { searchFromParams } from "@agrilink/validation";
import { Crumbs } from "@/components/market/crumbs";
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
  const result = await searchProducts(searchFromParams(sp, { category: slug }));
  const name = t(`cat.${category.nameKey}`);
  return (
    <>
      <Crumbs items={[{ label: name }]} />
      <h1 className="font-display text-ink mb-4 text-3xl font-bold">{name}</h1>
      {category.restricted ? (
        <p className="bg-gold/15 text-ink mb-5 max-w-prose rounded-xl px-4 py-3 text-sm">
          {t("restrictedNote")}
        </p>
      ) : null}
      <ResultsView
        result={result}
        basePath={`/market/c/${slug}`}
        searchParams={sp}
        category={slug}
      />
    </>
  );
}
