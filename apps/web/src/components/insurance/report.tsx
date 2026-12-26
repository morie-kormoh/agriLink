import { getTranslations } from "next-intl/server";
import { StatStrip, StatusBadge } from "@agrilink/ui/components/blocks";
import { formatLe } from "@agrilink/validation";
import type { Actor } from "@agrilink/validation/permissions";
import { DataList } from "@/components/data-list";
import { formatDate } from "@/lib/format";
import { insuranceReport } from "@/server/insurance/products";
import { claimTone } from "./tones";

/** Numbers, payouts and readings: for an insurer its own, for SaloneFarm all of them. */
export async function InsuranceReport({ actor }: { actor: Actor }) {
  const t = await getTranslations("insurance");
  const r = await insuranceReport(actor);
  return (
    <div className="space-y-8">
      <StatStrip
        items={[
          { label: t("active"), value: r.active, hint: t("waitingN", { n: r.waiting }) },
          { label: t("exposure"), value: formatLe(r.exposureLe) },
          { label: t("premiums"), value: formatLe(r.premiumsLe) },
          {
            label: t("claimsPaid"),
            value: formatLe(r.claimsPaidLe),
            hint: t("claimsN", { n: r.claimsPaid }),
          },
          {
            label: t("claimsOpen"),
            value: r.claimsOpen,
            tone: r.claimsOpen ? "danger" : undefined,
          },
        ]}
      />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("claims")}</h2>
        <DataList
          empty={t("noClaims")}
          heads={[
            [t("farmer")],
            [t("policy")],
            [t("district")],
            [t("month")],
            [t("amount"), true],
            [t("statusLabel")],
          ]}
          rows={r.latest.map((c) => ({
            key: c.id,
            cells: [
              <span key="f">
                {c.policy.farmer.fullName}
                <span className="text-muted-foreground block text-xs">
                  {c.policy.farmer.agrilinkId}
                </span>
              </span>,
              c.policy.ref,
              c.triggerEvent.district.name,
              c.triggerEvent.period,
              formatLe(c.amountLe.toFixed(2)),
              <StatusBadge key="s" tone={claimTone(c.status)}>
                {t(`claimStatus.${c.status}`)}
              </StatusBadge>,
            ],
          }))}
        />
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("readings")}</h2>
        <DataList
          empty={t("noReadings")}
          heads={[
            [t("product")],
            [t("district")],
            [t("month")],
            [t("measured"), true],
            [t("result")],
            [t("farmers"), true],
            [t("recordedOn")],
          ]}
          rows={r.readings.map((e) => ({
            key: e.id,
            cells: [
              e.product.name,
              e.district.name,
              e.period,
              Number(e.value),
              e.triggered ? t("pays", { pct: Number(e.payoutPct) }) : t("noPay"),
              e._count.claims,
              formatDate(e.createdAt),
            ],
          }))}
        />
      </section>
    </div>
  );
}
