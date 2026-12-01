import { getTranslations } from "next-intl/server";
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
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const q = one("q")?.slice(0, 80);
  const result = await searchProducts({
    q,
    category: one("category") || undefined,
    district: one("district"),
    sellerKind: one("sellerKind") as "COOPERATIVE" | "AGRO_DEALER" | undefined,
    delivery: one("delivery") === "true" ? true : undefined,
    sort: (one("sort") as "new") ?? "new",
    page: one("page") ? Number(one("page")) : 1,
  });
  return (
    <>
      <h1 className="font-display text-ink mb-5 text-3xl font-bold">
        {q ? t("searchTitle", { q }) : t("allProducts")}
      </h1>
      <ResultsView
        result={result}
        basePath="/market/search"
        searchParams={sp}
        keepCategory={one("category") || undefined}
      />
    </>
  );
}
