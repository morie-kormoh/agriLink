import { InsuranceProductPage } from "@/components/insurance/product-page";
import { requirePortal } from "@/server/auth/actor";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requirePortal("/admin");
  return <InsuranceProductPage actor={actor} id={(await params).id} />;
}
