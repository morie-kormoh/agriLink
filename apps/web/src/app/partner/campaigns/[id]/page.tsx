import { CampaignDetailPage } from "@/components/funding/campaign-pages";
import { requirePortal } from "@/server/auth/actor";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requirePortal("/partner");
  return <CampaignDetailPage actor={actor} id={(await params).id} base="/partner/campaigns" />;
}
