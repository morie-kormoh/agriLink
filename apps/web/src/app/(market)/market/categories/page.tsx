import { getTranslations } from "next-intl/server";
import { CategoryTile } from "@/components/market/category-tile";
import { Crumbs } from "@/components/market/crumbs";
import { listCategories } from "@/server/market/catalogue";

export async function generateMetadata() {
  const t = await getTranslations("market");
  return { title: t("tabCategories") };
}

/** All categories (the phone "Categories" tab). */
export default async function CategoriesPage() {
  const t = await getTranslations("market");
  const cats = await listCategories();
  const groups = [
    { title: t("produceTitle"), items: cats.filter((c) => c.kind === "PRODUCE") },
    { title: t("inputsTitle"), items: cats.filter((c) => c.kind === "INPUT") },
  ];
  return (
    <>
      <Crumbs items={[{ label: t("tabCategories") }]} />
      <div className="space-y-8">
        <h1 className="font-display text-ink text-3xl font-bold">{t("tabCategories")}</h1>
        {groups.map((g) => (
          <section key={g.title} className="space-y-3">
            <h2 className="font-display text-ink text-xl font-semibold">{g.title}</h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:gap-4">
              {g.items.map((c) => (
                <li key={c.id}>
                  <CategoryTile
                    slug={c.slug}
                    icon={c.icon}
                    label={t(`cat.${c.nameKey}`)}
                    note={t("productsCount", { count: c.count })}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
