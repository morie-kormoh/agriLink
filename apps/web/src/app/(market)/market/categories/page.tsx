import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CategoryIcon } from "@/components/market/category-icon";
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
    { title: t("inputsTitle"), items: cats.filter((c) => c.kind === "INPUT") },
    { title: t("produceTitle"), items: cats.filter((c) => c.kind === "PRODUCE") },
  ];
  return (
    <div className="space-y-8">
      <h1 className="font-display text-ink text-3xl font-bold">{t("tabCategories")}</h1>
      {groups.map((g) => (
        <section key={g.title} className="space-y-3">
          <h2 className="font-display text-ink text-xl font-semibold">{g.title}</h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {g.items.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/market/c/${c.slug}`}
                  className="bg-card hover:border-primary flex min-h-16 items-center gap-3 rounded-xl border p-3"
                >
                  <CategoryIcon name={c.icon} className="text-indigo size-6 shrink-0" />
                  <span className="min-w-0">
                    <span className="text-ink block font-semibold">{t(`cat.${c.nameKey}`)}</span>
                    <span className="text-slate text-xs">
                      {t("productsCount", { count: c.count })}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
