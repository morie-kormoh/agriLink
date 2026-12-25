import { getTranslations } from "next-intl/server";
import { AnalyticsPage, type AnalyticsSearch } from "@/components/analytics/analytics-page";
import { requirePortal } from "@/server/auth/actor";

/** Module 11: totals only. Groups under five people are hidden (server/analytics/privacy.ts). */
export default async function Page({ searchParams }: { searchParams: Promise<AnalyticsSearch> }) {
  const { actor } = await requirePortal("/programme");
  const t = await getTranslations("programme");
  return (
    <AnalyticsPage actor={actor} base="/programme" search={await searchParams} title={t("title")} />
  );
}
