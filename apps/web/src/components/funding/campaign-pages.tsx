import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PencilIcon, PlusIcon } from "lucide-react";
import { PageHeader, StatStrip, StatusBadge } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@agrilink/ui/components/card";
import { Alert, AlertDescription } from "@agrilink/ui/components/misc";
import { formatLe } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { DataList } from "@/components/data-list";
import { formatDate } from "@/lib/format";
import {
  campaignChoices,
  campaignImpact,
  getCampaign,
  listCampaigns,
} from "@/server/funding/campaigns";
import { campaignMoney, campaignOwed } from "@/server/funding/paybacks";
import {
  CampaignForm,
  DeployCampaign,
  FinishCampaign,
  ReviewCampaign,
  SubmitCampaign,
} from "./campaign-client";
import { CampaignPayback } from "./payback-client";
import { campaignTone } from "./tones";

/** The same list for the co-op (its own), the partner and lender (sent to them) and SaloneFarm. */
export async function CampaignsPage({ actor, base }: { actor: Actor; base: string }) {
  const t = await getTranslations("campaigns");
  const rows = await listCampaigns(actor);
  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          can(actor, "campaign.create") ? (
            <Button asChild>
              <Link href={`${base}/new`}>
                <PlusIcon /> {t("new")}
              </Link>
            </Button>
          ) : null
        }
      />
      <DataList
        empty={t("none")}
        heads={[
          [t("f.title")],
          [t("coop")],
          [t("statusLabel")],
          [t("raised"), true],
          [t("target"), true],
          [t("f.closesAt")],
        ]}
        rows={rows.map((c) => ({
          key: c.id,
          cells: [
            <Link
              key="t"
              href={`${base}/${c.id}`}
              className="text-primary block min-w-44 font-semibold whitespace-normal hover:underline"
            >
              {c.title}
            </Link>,
            <span key="o" className="block min-w-40 whitespace-normal">
              {c.cooperative.name}
            </span>,
            <StatusBadge key="s" tone={campaignTone(c.status)}>
              {t(`status.${c.status}`)}
            </StatusBadge>,
            formatLe(c.raisedLe.toFixed(2)),
            formatLe(c.targetLe.toFixed(2)),
            formatDate(c.closesAt),
          ],
        }))}
      />
    </>
  );
}

export async function CampaignEditPage({ actor, id }: { actor: Actor; id?: string }) {
  const t = await getTranslations("campaigns");
  const [{ partners, products }, c] = await Promise.all([
    campaignChoices(actor),
    id ? getCampaign(actor, id) : null,
  ]);
  const iso = (d?: Date) => d?.toISOString().slice(0, 10) ?? "";
  return (
    <>
      <PageHeader title={c?.title ?? t("new")} description={t("newHint")} />
      {partners.length ? null : (
        <Alert className="mb-4">
          <AlertDescription>{t("noPartner")}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardContent className="pt-6">
          <CampaignForm
            id={id}
            partners={partners}
            products={products.map((p) => ({
              id: p.id,
              name: `${p.name} (${p.lenderOrg.name})`,
            }))}
            initial={{
              title: c?.title ?? "",
              story: c?.story ?? "",
              targetLe: c?.targetLe.toFixed(2) ?? "",
              expectedReturnPct: c?.expectedReturnPct?.toString() ?? "",
              riskDisclosure: c?.riskDisclosure ?? t("riskDefault"),
              partnerOrgId: c?.partnerOrgId ?? "",
              loanProductId: c?.loanProductId ?? "",
              opensAt: iso(c?.opensAt ?? new Date()),
              closesAt: iso(c?.closesAt),
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}

export async function CampaignDetailPage({
  actor,
  id,
  base,
}: {
  actor: Actor;
  id: string;
  base: string;
}) {
  const t = await getTranslations("campaigns");
  const c = await getCampaign(actor, id);
  const partner = actor.role === "FUNDING_PARTNER";
  const seesMoney = partner || actor.role === "SUPER_ADMIN";
  const paying = partner && ["DEPLOYED", "REPAYING"].includes(c.status);
  const [owed, money] = paying
    ? await Promise.all([campaignOwed(id), campaignMoney(id)])
    : [null, null];
  const impact = seesMoney ? await campaignImpact(id) : null;
  const portal = base.replace(/\/campaigns$/, "");
  const coop = actor.role === "COOP_ADMIN" || actor.role === "COOP_STAFF";
  const mine = partner ? c.partnerApprovedAt : c.lenderApprovedAt;
  const toReview = c.status === "SUBMITTED" && can(actor, "campaign.review") && !mine;
  const draft = c.status === "DRAFT" && can(actor, "campaign.create");
  const isPublic = !["DRAFT", "SUBMITTED"].includes(c.status);
  return (
    <div className="space-y-6">
      <PageHeader
        title={c.title}
        description={`${c.ref} · ${c.cooperative.name}`}
        actions={
          <>
            <StatusBadge tone={campaignTone(c.status)}>{t(`status.${c.status}`)}</StatusBadge>
            {draft ? (
              <>
                <Button asChild variant="outline">
                  <Link href={`${base}/${c.id}?edit=1`}>
                    <PencilIcon /> {t("edit")}
                  </Link>
                </Button>
                <SubmitCampaign id={c.id} />
              </>
            ) : null}
            {isPublic ? (
              <Button asChild variant="outline">
                <Link href={`/fund/${c.slug}`}>{t("publicPage")}</Link>
              </Button>
            ) : null}
            {isPublic && (seesMoney || coop) ? (
              <Button asChild variant="outline">
                <Link href={`${portal}/pledges?campaign=${c.id}`}>{t("pledges")}</Link>
              </Button>
            ) : null}
            {isPublic ? (
              <Button asChild variant="outline">
                <Link href={`${portal}/repayments?campaign=${c.id}`}>{t("repayments")}</Link>
              </Button>
            ) : null}
          </>
        }
      />
      {c.status === "DRAFT" && c.reviewNote ? (
        <Alert>
          <AlertDescription>
            <b>{t("mustChange")}</b> {c.reviewNote}
          </AlertDescription>
        </Alert>
      ) : null}
      {c.status === "SUBMITTED" ? (
        <p className="text-sm">
          {t("waitingFor", {
            names: [
              c.partnerApprovedAt ? null : c.partnerOrg.name,
              c.lenderApprovedAt ? null : c.loanProduct.lenderOrg.name,
            ]
              .filter(Boolean)
              .join(", "),
          })}
        </p>
      ) : null}
      <StatStrip
        items={[
          { label: t("raised"), value: formatLe(c.raisedLe.toFixed(2)) },
          { label: t("target"), value: formatLe(c.targetLe.toFixed(2)) },
          ...(impact
            ? [
                { label: t("lent"), value: formatLe(impact.lentLe) },
                {
                  label: t("repaid"),
                  value: formatLe(impact.repaidLe),
                  hint: `${impact.repaidPct}%`,
                },
              ]
            : []),
        ]}
      />
      {toReview ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("yourDecision")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ReviewCampaign id={c.id} />
          </CardContent>
        </Card>
      ) : null}
      {money ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("payback.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>{t("payback.body")}</p>
            <p className="font-semibold">
              {Number(money.farmersLe) > 0
                ? t("payback.money", {
                    farmers: formatLe(money.farmersLe),
                    backers: formatLe(money.backersLe),
                    left: formatLe(money.leftLe),
                  })
                : t("payback.noMoney")}
            </p>
            <CampaignPayback
              campaigns={[{ id: c.id, title: c.title }]}
              disabled={Number(money.leftLe) === 0}
            />
          </CardContent>
        </Card>
      ) : null}
      {partner && ["FUNDED", "DEPLOYED", "REPAYING"].includes(c.status) ? (
        <Card>
          <CardHeader>
            <CardTitle>{c.status === "FUNDED" ? t("payLender") : t("finishTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              {c.status === "FUNDED"
                ? t("payLenderBody", {
                    amount: formatLe(c.raisedLe.toFixed(2)),
                    lender: c.loanProduct.lenderOrg.name,
                  })
                : t("finishBody")}
            </p>
            {owed ? <FinishCampaign id={c.id} {...owed} /> : <DeployCampaign id={c.id} />}
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardContent className="space-y-4 pt-6 text-sm">
          <dl className="grid gap-3 sm:grid-cols-2">
            {(
              [
                [t("f.partnerOrgId"), c.partnerOrg.name],
                [t("f.loanProductId"), `${c.loanProduct.name} (${c.loanProduct.lenderOrg.name})`],
                [t("f.opensAt"), formatDate(c.opensAt)],
                [t("f.closesAt"), formatDate(c.closesAt)],
                [
                  t("f.expectedReturnPct"),
                  c.expectedReturnPct ? `${Number(c.expectedReturnPct)}%` : "—",
                ],
                ...(c.deployReference ? [[t("transferRef"), c.deployReference] as const] : []),
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <div>
            <h2 className="font-semibold">{t("f.story")}</h2>
            <p className="mt-1 max-w-prose whitespace-pre-line">{c.story}</p>
          </div>
          <div>
            <h2 className="font-semibold">{t("f.riskDisclosure")}</h2>
            <p className="mt-1 max-w-prose whitespace-pre-line">{c.riskDisclosure}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
