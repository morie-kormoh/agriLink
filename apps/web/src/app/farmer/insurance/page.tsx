import { FarmerInsurance } from "@/components/insurance/farmer-insurance";
import { requirePortal } from "@/server/auth/actor";

export default async function Page() {
  const { actor } = await requirePortal("/farmer");
  return <FarmerInsurance actor={actor} />;
}
