import { ProblemsPage } from "@/components/funding/problem-pages";
import { requirePortal } from "@/server/auth/actor";

type Search = Promise<{ status?: string; page?: string }>;

export default async function Page({ searchParams }: { searchParams: Search }) {
  const { actor } = await requirePortal("/admin");
  return <ProblemsPage actor={actor} portal="/admin" search={await searchParams} />;
}
