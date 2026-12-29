import { PledgeDetailPage } from "@/components/funding/problem-pages";
import { requirePortal } from "@/server/auth/actor";

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  const { actor } = await requirePortal("/admin");
  return <PledgeDetailPage actor={actor} portal="/admin" pledgeRef={(await params).ref} />;
}
