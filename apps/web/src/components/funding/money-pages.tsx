import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { DownloadIcon } from "lucide-react";
import { PledgeStatus } from "@agrilink/db/enums";
import { PageHeader, StatStrip, StatusBadge } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { NativeSelect } from "@agrilink/ui/components/native-select";
import { formatLe } from "@agrilink/validation";
import type { Actor } from "@agrilink/validation/permissions";
import { DataList } from "@/components/data-list";
import { FilterBar, FilterField, SearchInput } from "@/components/filter-bar";
import { Pagination } from "@/components/pagination";
import { formatDate } from "@/lib/format";
import { searchPledges } from "@/server/funding/pledges";
import { searchRepayments } from "@/server/funding/repayments";
import { CampaignPayback, PledgePayback } from "./payback-client";
import { pledgeTone } from "./tones";

/** Crowdfunding has two money lists: what backers put in (pledges) and what farmers pay back. */
export type MoneySearch = {
  campaign?: string;
  status?: string;
  month?: string;
  q?: string;
  page?: string;
};

function Filters({
  basePath,
  search,
  campaigns,
  labels,
  other,
  find,
}: {
  basePath: string;
  search: MoneySearch;
  campaigns: { id: string; ref: string; title: string }[];
  labels: { campaign: string; all: string; show: string };
  other: { name: "status" | "month"; label: string; options: [string, string][] };
  /** Label of the search box, for lists that have one. */
  find?: string;
}) {
  return (
    <FilterBar
      live
      basePath={basePath}
      active={!!(search.campaign || search[other.name] || (find && search.q))}
      submit={labels.show}
    >
      {find ? (
        <FilterField id="q" label={find} wide>
          <SearchInput id="q" name="q" defaultValue={search.q ?? ""} />
        </FilterField>
      ) : null}
      <FilterField id="campaign" label={labels.campaign} wide className="sm:max-w-sm">
        <NativeSelect id="campaign" name="campaign" defaultValue={search.campaign ?? ""}>
          <option value="">{labels.all}</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </NativeSelect>
      </FilterField>
      <FilterField id={other.name} label={other.label} className="col-span-2 sm:w-48">
        <NativeSelect id={other.name} name={other.name} defaultValue={search[other.name] ?? ""}>
          <option value="">{labels.all}</option>
          {other.options.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </FilterField>
    </FilterBar>
  );
}

function Csv({ path, search }: { path: string; search: MoneySearch }) {
  const q = new URLSearchParams();
  for (const k of ["campaign", "status", "month", "q"] as const) if (search[k]) q.set(k, search[k]);
  return (
    <Button asChild variant="outline">
      <a href={`${path}?${q}`} download>
        <DownloadIcon /> CSV
      </a>
    </Button>
  );
}

const CampaignLink = ({
  portal,
  c,
}: {
  portal: string;
  c: { id: string; ref: string; title: string };
}) => (
  <Link
    href={`${portal}/campaigns/${c.id}`}
    className="text-primary block min-w-40 font-medium whitespace-normal hover:underline"
  >
    {c.title}
  </Link>
);

export async function PledgesPage({
  actor,
  portal,
  search,
}: {
  actor: Actor;
  portal: string;
  search: MoneySearch;
}) {
  const t = await getTranslations("campaigns");
  const r = await searchPledges(actor, { ...search, page: Number(search.page) });
  const paying = (c: { status: string }) =>
    actor.role === "FUNDING_PARTNER" && ["DEPLOYED", "REPAYING"].includes(c.status);
  const open = r.campaigns.filter(paying).map((c) => ({ id: c.id, title: c.title }));
  return (
    <>
      <PageHeader
        title={t("pledges")}
        description={r.names ? t("pledgesSubtitle") : t("pledgesSubtitleCoop")}
        actions={
          <>
            {open.length ? (
              <CampaignPayback
                key={search.campaign}
                campaigns={open}
                campaignId={search.campaign}
              />
            ) : null}
            <Csv path="/api/campaigns/pledges.csv" search={search} />
          </>
        }
      />
      <StatStrip
        className="mb-5"
        items={[
          { label: t("paidIn"), value: formatLe(r.totals.paidLe) },
          { label: t("pledgeStatus.PLEDGED"), value: formatLe(r.totals.waitingLe) },
          { label: t("paidBackToBackers"), value: formatLe(r.totals.paidBackLe) },
          { label: t("pledgeStatus.REFUNDED"), value: formatLe(r.totals.refundedLe) },
        ]}
      />
      <Filters
        basePath={`${portal}/pledges`}
        search={search}
        campaigns={r.campaigns}
        labels={{ campaign: t("campaign"), all: t("all"), show: t("show") }}
        find={r.names ? t("findPledge") : t("findPledgeCoop")}
        other={{
          name: "status",
          label: t("statusLabel"),
          options: Object.values(PledgeStatus).map((s) => [s, t(`pledgeStatus.${s}`)]),
        }}
      />
      <DataList
        empty={search.q || search.campaign || search.status ? t("noPledgesFound") : t("noPledges")}
        heads={[
          [t("ref")],
          ...(r.names ? [[t("backer")] as [string]] : []),
          [t("campaign")],
          [t("amount"), true],
          [t("paidBack"), true],
          [t("statusLabel")],
          [t("date")],
        ]}
        rows={r.items.map((p) => ({
          key: p.id,
          cells: [
            <span key="r">
              {r.names ? (
                <Link
                  href={`${portal}/pledges/${p.ref}`}
                  className="text-primary font-medium hover:underline"
                >
                  {p.ref}
                </Link>
              ) : (
                p.ref
              )}
              {p.partnerRef ? (
                <span className="text-muted-foreground block max-w-40 text-xs break-all whitespace-normal">
                  {t("paymentRef", { ref: p.partnerRef })}
                </span>
              ) : null}
            </span>,
            ...(r.names
              ? [
                  <span key="b">
                    {p.backerName}
                    <span className="text-muted-foreground block text-xs">{p.backerContact}</span>
                  </span>,
                ]
              : []),
            <CampaignLink key="c" portal={portal} c={p.campaign} />,
            formatLe(p.amountLe.toFixed(2)),
            <span key="p" className="grid justify-items-end">
              {formatLe(p.repaidLe.toFixed(2))}
              {paying(p.campaign) && ["CONFIRMED", "REPAID"].includes(p.status) ? (
                <PledgePayback id={p.id} code={p.ref} backer={p.backerName ?? ""} />
              ) : null}
            </span>,
            <StatusBadge key="s" tone={pledgeTone(p.status)}>
              {t(`pledgeStatus.${p.status}`)}
            </StatusBadge>,
            formatDate(p.createdAt),
          ],
        }))}
      />
      <Pagination
        page={r.page}
        pages={r.pages}
        total={r.total}
        searchParams={search}
        basePath={`${portal}/pledges`}
      />
    </>
  );
}

const monthName = (m: string) => formatDate(`${m}-01`, { month: "long", year: "numeric" });

export async function RepaymentsPage({
  actor,
  portal,
  search,
}: {
  actor: Actor;
  portal: string;
  search: MoneySearch;
}) {
  const t = await getTranslations("campaigns");
  const r = await searchRepayments(actor, { ...search, page: Number(search.page) });
  return (
    <>
      <PageHeader
        title={t("repayments")}
        description={r.names ? t("repaymentsSubtitle") : t("repaymentsSubtitleTotals")}
        actions={<Csv path="/api/campaigns/repayments.csv" search={search} />}
      />
      {r.totals ? (
        <StatStrip
          className="mb-5"
          items={[
            { label: t("lent"), value: formatLe(r.totals.lentLe) },
            {
              label: t("repaid"),
              value: formatLe(r.totals.repaidLe),
              hint: `${r.totals.repaidPct}%`,
              tone: "good",
            },
            { label: t("stillOwed"), value: formatLe(r.totals.leftLe) },
            { label: t("farmers"), value: r.totals.farmers },
          ]}
        />
      ) : (
        <p className="bg-card mb-5 rounded-xl border p-4 text-sm">{t("fewFarmersHidden")}</p>
      )}
      <Filters
        basePath={`${portal}/repayments`}
        search={search}
        campaigns={r.campaigns}
        labels={{ campaign: t("campaign"), all: t("all"), show: t("show") }}
        other={{
          name: "month",
          label: t("month"),
          options: r.monthsWithPayments.map((m) => [m, monthName(m)]),
        }}
      />
      {r.names ? (
        <>
          <DataList
            empty={t("noRepayments")}
            heads={[
              [t("date")],
              [t("farmer")],
              [t("campaign")],
              [t("loan")],
              [t("amount"), true],
              [t("stillOwed"), true],
            ]}
            rows={r.items.map((p) => ({
              key: p.id,
              cells: [
                formatDate(p.createdAt),
                <span key="f">
                  {p.loan.farmer.fullName}
                  <span className="text-muted-foreground block text-xs">
                    {p.loan.farmer.agrilinkId}
                  </span>
                </span>,
                <CampaignLink key="c" portal={portal} c={p.loan.campaign!} />,
                p.loan.ref,
                formatLe(p.amountLe.toFixed(2)),
                formatLe((p.loan.totalDueLe ?? p.loan.repaidLe).minus(p.loan.repaidLe).toFixed(2)),
              ],
            }))}
          />
          <Pagination
            page={r.page}
            pages={r.pages}
            total={r.total}
            searchParams={search}
            basePath={`${portal}/repayments`}
          />
        </>
      ) : (
        <DataList
          empty={t("noRepayments")}
          heads={[[t("month")], [t("campaign")], [t("payments"), true], [t("total"), true]]}
          rows={r.months.map((m) => ({
            key: `${m.month}${m.campaign.id}`,
            cells: [
              monthName(m.month),
              <CampaignLink key="c" portal={portal} c={m.campaign} />,
              m.few ? "<5" : m.count,
              m.few ? t("hidden") : formatLe(m.totalLe),
            ],
          }))}
        />
      )}
    </>
  );
}

/** Both sides of the money on the partner's home page. */
export async function PartnerNumbers({ actor }: { actor: Actor }) {
  const t = await getTranslations("campaigns");
  const [p, r] = await Promise.all([searchPledges(actor, {}, 1), searchRepayments(actor, {}, 1)]);
  return (
    <StatStrip
      items={[
        { label: t("paidIn"), value: formatLe(p.totals.paidLe) },
        { label: t("lent"), value: formatLe(r.totals?.lentLe ?? "0") },
        {
          label: t("repaid"),
          value: formatLe(r.totals?.repaidLe ?? "0"),
          hint: `${r.totals?.repaidPct ?? 0}%`,
        },
        { label: t("paidBackToBackers"), value: formatLe(p.totals.paidBackLe) },
      ]}
    />
  );
}
