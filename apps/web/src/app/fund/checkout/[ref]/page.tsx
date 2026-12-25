import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { formatLe } from "@agrilink/validation";
import { DemoCheckout } from "@/components/funding/pledge-client";
import { isDemoMode } from "@/server/demo/flags";
import { pledgeStatus } from "@/server/funding/pledges";

/** Demo only: plays the licensed partner's payment page. No money moves. */
export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  if (!isDemoMode()) notFound();
  const p = await pledgeStatus((await params).ref);
  if (!p) notFound();
  const t = await getTranslations("fund");
  return (
    <div className="bg-card mx-auto max-w-lg space-y-4 rounded-xl border p-6">
      <p className="bg-gold/20 rounded-lg p-3 text-sm">{t("demoNote")}</p>
      <h1 className="text-xl font-bold">{p.campaign.partnerOrg.name}</h1>
      <p>{p.campaign.title}</p>
      <p className="font-display text-3xl font-bold tabular-nums">
        {formatLe(p.amountLe.toFixed(2))}
      </p>
      <p className="text-muted-foreground text-sm">{p.ref}</p>
      <DemoCheckout pledgeRef={p.ref} />
    </div>
  );
}
