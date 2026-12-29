import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StatusBadge } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { formatLe } from "@agrilink/validation";
import { PledgeCode } from "@/components/funding/pledge-client";
import { pledgeTone } from "@/components/funding/tones";
import { pledgeStatus } from "@/server/funding/pledges";

/** Where the partner sends the backer afterwards. Shows no name or contact. */
export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  const p = await pledgeStatus((await params).ref);
  if (!p) notFound();
  const t = await getTranslations("fund");
  const tc = await getTranslations("campaigns");
  const key =
    p.status === "CONFIRMED" || p.status === "REPAID"
      ? "thanksPaid"
      : p.status === "PLEDGED"
        ? "thanksWaiting"
        : "thanksCancelled";
  return (
    <div className="bg-card mx-auto max-w-lg space-y-4 rounded-xl border p-6">
      <StatusBadge tone={pledgeTone(p.status)}>{tc(`pledgeStatus.${p.status}`)}</StatusBadge>
      <h1 className="font-display text-2xl font-bold">{t(`${key}Title`)}</h1>
      <p>{t(key, { partner: p.campaign.partnerOrg.name })}</p>
      <dl className="text-sm">
        <dt className="text-muted-foreground">{t("amount")}</dt>
        <dd className="font-semibold tabular-nums">{formatLe(p.amountLe.toFixed(2))}</dd>
      </dl>
      <PledgeCode code={p.ref} />
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href={`/fund/check?code=${p.ref}`}>{t("check.title")}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={`/fund/${p.campaign.slug}`}>{t("backToCampaign")}</Link>
        </Button>
      </div>
    </div>
  );
}
