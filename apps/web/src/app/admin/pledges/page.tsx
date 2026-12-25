import { type MoneySearch, PledgesPage } from "@/components/funding/money-pages";
import { requirePortal } from "@/server/auth/actor";

export default async function Page({ searchParams }: { searchParams: Promise<MoneySearch> }) {
  const { actor } = await requirePortal("/admin");
  return <PledgesPage actor={actor} portal="/admin" search={await searchParams} />;
}
