import { AnalyticsPage, type AnalyticsSearch } from "@/components/analytics/analytics-page";
import { requirePortal } from "@/server/auth/actor";

export default async function Page({ searchParams }: { searchParams: Promise<AnalyticsSearch> }) {
  const { actor } = await requirePortal("/insurer");
  return <AnalyticsPage actor={actor} base="/insurer/analytics" search={await searchParams} />;
}
