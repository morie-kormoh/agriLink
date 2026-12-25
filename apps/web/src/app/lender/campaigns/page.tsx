import { CampaignsPage } from "@/components/funding/campaign-pages";
import { requirePortal } from "@/server/auth/actor";

export default async function Page() {
  const { actor } = await requirePortal("/lender");
  return <CampaignsPage actor={actor} base="/lender/campaigns" />;
}
