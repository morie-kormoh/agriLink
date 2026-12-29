import { ProblemsPage } from "@/components/funding/problem-pages";
import { requirePortal } from "@/server/auth/actor";

type Search = Promise<{ status?: string; page?: string }>;

export default async function Page({ searchParams }: { searchParams: Search }) {
  const { actor } = await requirePortal("/partner");
  return <ProblemsPage actor={actor} portal="/partner" search={await searchParams} />;
}
