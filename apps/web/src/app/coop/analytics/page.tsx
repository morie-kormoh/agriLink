import { AnalyticsPage, type AnalyticsSearch } from "@/components/analytics/analytics-page";
import { requirePortal } from "@/server/auth/actor";

export default async function Page({ searchParams }: { searchParams: Promise<AnalyticsSearch> }) {
  const { actor } = await requirePortal("/coop");
  return <AnalyticsPage actor={actor} base="/coop/analytics" search={await searchParams} />;
}
