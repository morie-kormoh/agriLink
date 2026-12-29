import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader, StatusBadge } from "@agrilink/ui/components/blocks";
import { Card, CardContent, CardHeader, CardTitle } from "@agrilink/ui/components/card";
import { HomeCharts } from "@/components/analytics/analytics-page";
import { PartnerNumbers } from "@/components/funding/money-pages";
import { campaignTone } from "@/components/funding/tones";
import { requirePortal } from "@/server/auth/actor";
import { listCampaigns } from "@/server/funding/campaigns";
import { listProblems } from "@/server/funding/problems";

/** The partner's day: what waits for a decision or a transfer, then the money. */
export default async function PartnerHome() {
  const { actor, context } = await requirePortal("/partner");
  const t = await getTranslations("campaigns");
  const waiting = (await listCampaigns(actor)).filter(
    (c) => c.status === "FUNDED" || (c.status === "SUBMITTED" && !c.partnerApprovedAt),
  );
  const { open } = await listProblems(actor, {}, 1);
  return (
    <div className="space-y-6">
      <PageHeader title={t("dashboard")} description={context.orgName ?? undefined} />
      <PartnerNumbers actor={actor} />
      <Card>
        <CardHeader>
          <CardTitle>{t("toDo")}</CardTitle>
        </CardHeader>
        <CardContent>
          {waiting.length || open ? (
            <ul className="divide-y">
              {open ? (
                <li className="py-3">
                  <Link
                    href="/partner/problems?status=OPEN"
                    className="text-primary font-semibold hover:underline"
                  >
                    {t("problemsToAnswer", { n: open })}
                  </Link>
                </li>
              ) : null}
              {waiting.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <Link
                    href={`/partner/campaigns/${c.id}`}
                    className="text-primary font-semibold hover:underline"
                  >
                    {c.title}
                  </Link>
                  <StatusBadge tone={campaignTone(c.status)}>{t(`status.${c.status}`)}</StatusBadge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">{t("nothingToDo")}</p>
          )}
        </CardContent>
      </Card>
      <HomeCharts
        actor={actor}
        picks={[
          ["funding", 0],
          ["funding", 2],
        ]}
        href="/partner/analytics"
      />
    </div>
  );
}
