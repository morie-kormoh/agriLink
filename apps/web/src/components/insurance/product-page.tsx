import { getTranslations } from "next-intl/server";
import { prisma } from "@agrilink/db";
import type { TriggerSpec } from "@agrilink/finance";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { Card, CardContent } from "@agrilink/ui/components/card";
import { Alert, AlertDescription } from "@agrilink/ui/components/misc";
import type { Actor } from "@agrilink/validation/permissions";
import { getInsuranceProduct } from "@/server/insurance/products";
import { getReferenceData } from "@/server/reference";
import { InsuranceProductForm } from "./insurer-client";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** New or existing insurance product (AgriLink admin). Read-only once farmers agreed to it. */
export async function InsuranceProductPage({ actor, id }: { actor: Actor; id?: string }) {
  const t = await getTranslations("insurance");
  const [p, ref, insurers, loanProducts] = await Promise.all([
    id ? getInsuranceProduct(actor, id) : null,
    getReferenceData(actor),
    prisma.organization.findMany({
      where: { type: "INSURER", active: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.loanProduct.findMany({
      select: { id: true, name: true, lenderOrg: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
  ]);
  const spec = p?.triggerSpec as unknown as TriggerSpec | undefined;
  const code = new Map(ref.districts.map((d) => [d.id, d.code]));
  const locked = !!p?._count.policies;
  return (
    <>
      <PageHeader title={p?.name ?? t("newProduct")} description={t("adminHint")} />
      {locked ? (
        <Alert className="mb-4">
          <AlertDescription>{t("locked", { n: p._count.policies })}</AlertDescription>
        </Alert>
      ) : null}
      <Card>
        <CardContent className="pt-6">
          <InsuranceProductForm
            id={id}
            locked={locked}
            insurers={insurers}
            crops={ref.crops.map((c) => ({ id: c.id, name: c.name }))}
            districts={ref.districts.map((d) => ({ id: d.id, name: d.name, code: d.code }))}
            loanProducts={loanProducts.map((l) => ({
              id: l.id,
              name: `${l.name} (${l.lenderOrg.name})`,
            }))}
            initial={{
              insurerOrgId: p?.insurerOrgId ?? "",
              name: p?.name ?? "",
              description: p?.description ?? "",
              type: p?.type === "AREA_YIELD" ? "AREA_YIELD" : "WEATHER_INDEX",
              cropIds: p?.cropIds ?? [],
              districtIds: p?.districtIds ?? [],
              premiumPct: p?.premiumPct.toString() ?? "",
              sumInsuredRule: p?.sumInsuredRule ?? "FIXED",
              fixedSumLe: p?.fixedSumLe?.toFixed(2) ?? "",
              direction: spec?.direction ?? "BELOW",
              steps: spec?.tiers.map((s) => ({
                threshold: String(s.threshold),
                payoutPct: String(s.payoutPct),
              })) ?? [{ threshold: "", payoutPct: "" }],
              districtSteps: Object.entries(spec?.byDistrict ?? {})
                .flatMap(([d, steps]) =>
                  steps.map((s) => `${code.get(d) ?? d}, ${s.threshold}, ${s.payoutPct}`),
                )
                .join("\n"),
              enrolBy: p ? iso(p.enrolBy) : "",
              coverFrom: p ? iso(p.coverFrom) : "",
              coverTo: p ? iso(p.coverTo) : "",
              bundleWithLoanProductIds: p?.bundleWithLoanProductIds ?? [],
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
