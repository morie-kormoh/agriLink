import { SellerOrderPage } from "@/components/market/seller/seller-pages";

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  return <SellerOrderPage prefix="/dealer" orderRef={(await params).ref} />;
}
