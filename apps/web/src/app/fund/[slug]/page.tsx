import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StatusBadge } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { Progress } from "@agrilink/ui/components/misc";
import { formatLe } from "@agrilink/validation";
import { PledgeForm } from "@/components/funding/pledge-client";
import { campaignTone } from "@/components/funding/tones";
import { formatDate } from "@/lib/format";
import { publicCampaign } from "@/server/funding/campaigns";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const c = await publicCampaign((await params).slug);
  return { title: c?.title ?? "SaloneFarm" };
}

/** One campaign for the public: who, what for, what can go wrong, and what became of the money. */
export default async function CampaignPage({ params }: Props) {
  const c = await publicCampaign((await params).slug);
  if (!c) notFound();
  const t = await getTranslations("fund");
  const tc = await getTranslations("campaigns");
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[1.4fr_1fr]">
      <article className="space-y-6">
        <header className="space-y-2">
          <StatusBadge tone={campaignTone(c.status)}>{tc(`status.${c.status}`)}</StatusBadge>
          <h1 className="font-display text-ink text-3xl font-bold sm:text-4xl dark:text-white">
            {c.title}
          </h1>
          <p className="text-muted-foreground">
            {c.cooperative.name}
            {c.cooperative.district ? ` · ${c.cooperative.district.name}` : ""}
          </p>
        </header>
        <p className="max-w-prose whitespace-pre-line">{c.story}</p>
        <section className="border-gold bg-gold/15 rounded-xl border p-5">
          <h2 className="text-lg font-bold">{t("riskTitle")}</h2>
          <p className="mt-2 max-w-prose whitespace-pre-line">{c.riskDisclosure}</p>
        </section>
        <section>
          <h2 className="text-lg font-bold">{t("howTitle")}</h2>
          <ol className="mt-2 list-decimal space-y-2 pl-5">
            <li>{t("how1", { partner: c.partnerOrg.name })}</li>
            <li>{t("how2", { lender: c.loanProduct.lenderOrg.name })}</li>
            <li>{t("how3")}</li>
            <li>{t("how4", { partner: c.partnerOrg.name })}</li>
          </ol>
        </section>
        {c.impact || c.fewFarmers ? (
          <section>
            <h2 className="text-lg font-bold">{t("impactTitle")}</h2>
            {c.impact ? (
              <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
                {[
                  [t("farmers"), String(c.impact.farmers)],
                  [tc("lent"), formatLe(c.impact.lentLe)],
                  [tc("repaid"), `${c.impact.repaidPct}%`],
                ].map(([k, v]) => (
                  <div key={k} className="bg-card rounded-xl border p-3">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="font-display text-xl font-bold tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-muted-foreground mt-2">{t("fewFarmers")}</p>
            )}
          </section>
        ) : null}
      </article>
      <aside className="bg-card space-y-5 rounded-xl border p-5 lg:sticky lg:top-6">
        <div className="space-y-2">
          <p className="font-display text-3xl font-bold tabular-nums">
            {formatLe(c.raisedLe.toFixed(2))}
          </p>
          <p className="text-muted-foreground text-sm">
            {t("ofTarget", { target: formatLe(c.targetLe.toFixed(2)), n: c.backers })}
          </p>
          <Progress
            aria-label={tc("raised")}
            value={Math.min(100, (Number(c.raisedLe) / Number(c.targetLe)) * 100)}
          />
        </div>
        <p className="text-sm">
          {c.expectedReturnPct ? t("return", { pct: Number(c.expectedReturnPct) }) : t("noReturn")}
        </p>
        {c.open ? (
          <>
            <p className="text-sm">{t("closes", { date: formatDate(c.closesAt) })}</p>
            <PledgeForm slug={c.slug} partner={c.partnerOrg.name} leftLe={c.leftLe} />
          </>
        ) : (
          <p className="bg-secondary rounded-lg p-3 text-sm">{t("notOpen")}</p>
        )}
        {/* Whatever the status: people who gave come back here to see what was paid back. */}
        <div className="space-y-2 border-t pt-4">
          <p className="text-sm">{t("check.already")}</p>
          <Button asChild variant="outline" className="w-full">
            <Link href="/fund/check">{t("check.title")}</Link>
          </Button>
        </div>
      </aside>
    </div>
  );
}
