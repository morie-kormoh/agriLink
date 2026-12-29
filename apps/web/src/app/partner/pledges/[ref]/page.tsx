import { PledgeDetailPage } from "@/components/funding/problem-pages";
import { requirePortal } from "@/server/auth/actor";

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  const { actor } = await requirePortal("/partner");
  return <PledgeDetailPage actor={actor} portal="/partner" pledgeRef={(await params).ref} />;
}
