import { SellerOrdersPage } from "@/components/market/seller/seller-pages";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  return <SellerOrdersPage prefix="/coop" tab={(await searchParams).tab} />;
}
