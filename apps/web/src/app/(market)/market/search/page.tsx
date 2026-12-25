import { getTranslations } from "next-intl/server";
import { searchFromParams } from "@agrilink/validation";
import { Crumbs } from "@/components/market/crumbs";
import { ResultsView } from "@/components/market/results";
import { searchProducts } from "@/server/market/catalogue";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props) {
  const q = (await searchParams).q;
  const t = await getTranslations("market");
  return { title: typeof q === "string" && q ? t("searchTitle", { q }) : t("search") };
}

export default async function SearchPage({ searchParams }: Props) {
  const sp = await searchParams;
  const t = await getTranslations("market");
  const result = await searchProducts(searchFromParams(sp));
  const { q, category } = result.filters;
  const title = q ? t("searchTitle", { q }) : t("allProducts");
  return (
    <>
      <Crumbs items={[{ label: title }]} />
      <h1 className="font-display text-ink mb-4 text-3xl font-bold break-words">{title}</h1>
      <ResultsView
        result={result}
        basePath="/market/search"
        searchParams={sp}
        keepCategory={category}
        category={category}
      />
    </>
  );
}
