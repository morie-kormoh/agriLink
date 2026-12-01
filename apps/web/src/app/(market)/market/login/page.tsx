import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MarketLogin } from "@/components/market/market-login";
import { devFixedOtp } from "@/server/auth/otp";
import { getMarketUser } from "@/server/market/actor";

export async function generateMetadata() {
  const t = await getTranslations("market");
  return { title: t("signIn") };
}

export default async function MarketLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const safe = next && next.startsWith("/market") && !next.startsWith("//") ? next : null;
  if (await getMarketUser()) redirect(safe ?? "/market");
  return <MarketLogin next={safe} demoCode={devFixedOtp()} />;
}
