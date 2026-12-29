import { getTranslations } from "next-intl/server";
import { CheckPledge } from "@/components/funding/check-pledge";

export async function generateMetadata() {
  const t = await getTranslations("fund.check");
  return { title: t("title"), description: t("lead") };
}

/** A backer without an account looks up what became of their money. */
export default async function CheckPledgePage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const { code } = await searchParams;
  const t = await getTranslations("fund.check");
  return (
    <div className="mx-auto max-w-lg space-y-6">
      <header className="space-y-2">
        <h1 className="font-display text-ink text-3xl font-bold dark:text-white">{t("title")}</h1>
        <p className="text-muted-foreground">{t("lead")}</p>
      </header>
      <CheckPledge code={typeof code === "string" ? code.slice(0, 40) : ""} />
    </div>
  );
}
