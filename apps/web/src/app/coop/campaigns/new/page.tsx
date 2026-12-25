import { CampaignEditPage } from "@/components/funding/campaign-pages";
import { requirePortal } from "@/server/auth/actor";

export default async function Page() {
  const { actor } = await requirePortal("/coop");
  return <CampaignEditPage actor={actor} />;
}
