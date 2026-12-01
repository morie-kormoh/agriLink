import { SellerProductPage } from "@/components/market/seller/seller-pages";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <SellerProductPage prefix="/dealer" id={(await params).id} />;
}
