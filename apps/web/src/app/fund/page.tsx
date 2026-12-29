import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SproutIcon } from "lucide-react";
import { EmptyState, StatusBadge } from "@agrilink/ui/components/blocks";
import { Progress } from "@agrilink/ui/components/misc";
import { formatLe } from "@agrilink/validation";
import { campaignTone } from "@/components/funding/tones";
import { formatDate, percent } from "@/lib/format";
import { publicCampaigns } from "@/server/funding/campaigns";

export async function generateMetadata() {
  const t = await getTranslations("fund");
  return { title: t("title"), description: t("lead") };
}

export default async function FundPage() {
  const t = await getTranslations("fund");
  const tc = await getTranslations("campaigns");
  const campaigns = await publicCampaigns();
  return (
    <>
      <h1 className="font-display text-ink text-3xl font-bold sm:text-4xl dark:text-white">
        {t("title")}
      </h1>
      <p className="text-muted-foreground mt-2 max-w-2xl text-lg">{t("lead")}</p>
      <p className="bg-gold/20 mt-4 max-w-2xl rounded-lg p-3 text-sm">{t("riskShort")}</p>
      <p className="mt-4 text-sm">
        {t("check.already")}{" "}
        <Link href="/fund/check" className="text-primary font-medium hover:underline">
          {t("check.title")}
        </Link>
      </p>
      {campaigns.length ? (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2">
          {campaigns.map((c) => (
            <li key={c.id}>
              <Link
                href={`/fund/${c.slug}`}
                className="bg-card hover:border-indigo/50 flex h-full flex-col gap-3 rounded-xl border p-5"
              >
                <span className="flex items-start justify-between gap-3">
                  <h2 className="font-display text-xl font-bold">{c.title}</h2>
                  <StatusBadge tone={campaignTone(c.status)}>
                    {tc(`status.${c.status}`)}
                  </StatusBadge>
                </span>
                <span className="text-muted-foreground text-sm">
                  {c.cooperative.name}
                  {c.cooperative.district ? ` · ${c.cooperative.district.name}` : ""}
                </span>
                <span className="mt-auto space-y-2">
                  <Progress
                    aria-label={tc("raised")}
                    value={Math.min(100, (Number(c.raisedLe) / Number(c.targetLe)) * 100)}
                  />
                  <span className="flex justify-between text-sm">
                    <b className="tabular-nums">
                      {t("raisedOf", {
                        raised: formatLe(c.raisedLe.toFixed(2)),
                        target: formatLe(c.targetLe.toFixed(2)),
                      })}
                    </b>
                    <span>{percent(Number(c.raisedLe), Number(c.targetLe))}</span>
                  </span>
                  {c.status === "LIVE" ? (
                    <span className="text-muted-foreground block text-sm">
                      {t("closes", { date: formatDate(c.closesAt) })}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState className="mt-8" icon={SproutIcon} title={t("none")} />
      )}
    </>
  );
}
