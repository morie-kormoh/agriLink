import { type MoneySearch, RepaymentsPage } from "@/components/funding/money-pages";
import { requirePortal } from "@/server/auth/actor";

export default async function Page({ searchParams }: { searchParams: Promise<MoneySearch> }) {
  const { actor } = await requirePortal("/admin");
  return <RepaymentsPage actor={actor} portal="/admin" search={await searchParams} />;
}
