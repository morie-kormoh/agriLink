import { getTranslations } from "next-intl/server";
import { DownloadIcon } from "lucide-react";
import { PageHeader, StatusBadge } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { formatLe } from "@agrilink/validation";
import { DataList } from "@/components/data-list";
import { policyTone } from "@/components/insurance/tones";
import { requirePortal } from "@/server/auth/actor";
import { insurancePolicies } from "@/server/insurance/products";

/** Every policy, with the premium checked against the ledger. */
export default async function Page() {
  const { actor } = await requirePortal("/insurer");
  const t = await getTranslations("insurance");
  const rows = await insurancePolicies(actor);
  const wrong = rows.filter((r) => !r.matches).length;
  return (
    <>
      <PageHeader
        title={t("policies")}
        description={wrong ? t("mismatches", { n: wrong }) : t("allMatch")}
        actions={
          <Button asChild variant="outline">
            <a href="/api/insurance/policies.csv" download>
              <DownloadIcon /> CSV
            </a>
          </Button>
        }
      />
      <DataList
        empty={t("noPolicies")}
        heads={[
          [t("policy")],
          [t("farmer")],
          [t("district")],
          [t("statusLabel")],
          [t("premium"), true],
          [t("paid"), true],
          [t("sumInsured"), true],
          [t("claimsPaid"), true],
          [t("ledger")],
        ]}
        rows={rows.slice(0, 500).map((r) => ({
          key: r.id,
          cells: [
            <span key="p">
              {r.ref}
              <span className="text-muted-foreground block text-xs">{r.product}</span>
            </span>,
            <span key="f">
              {r.farmer}
              <span className="text-muted-foreground block text-xs">{r.agrilinkId}</span>
            </span>,
            r.district,
            <StatusBadge key="s" tone={policyTone(r.status)}>
              {t(`status.${r.status}`)}
            </StatusBadge>,
            formatLe(r.premiumLe),
            formatLe(r.paidLe),
            formatLe(r.sumInsuredLe),
            formatLe(r.claimsPaidLe),
            <StatusBadge key="l" tone={r.matches ? "success" : "destructive"}>
              {r.matches ? t("matches") : t("differs", { amount: formatLe(r.ledgerLe) })}
            </StatusBadge>,
          ],
        }))}
      />
      {rows.length > 500 ? (
        <p className="text-muted-foreground mt-3 text-sm">{t("first500", { n: rows.length })}</p>
      ) : null}
    </>
  );
}
