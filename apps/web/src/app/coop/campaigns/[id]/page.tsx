import { CampaignDetailPage, CampaignEditPage } from "@/components/funding/campaign-pages";
import { requirePortal } from "@/server/auth/actor";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const { actor } = await requirePortal("/coop");
  const { id } = await params;
  return (await searchParams).edit ? (
    <CampaignEditPage actor={actor} id={id} />
  ) : (
    <CampaignDetailPage actor={actor} id={id} base="/coop/campaigns" />
  );
}
