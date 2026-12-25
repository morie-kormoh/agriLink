import { getTranslations } from "next-intl/server";
import { HandshakeIcon } from "lucide-react";
import { EmptyState, PageHeader, StatusBadge } from "@agrilink/ui/components/blocks";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@agrilink/ui/components/card";
import { PartnerForm } from "@/components/insurance/insurer-client";
import { requirePortal } from "@/server/auth/actor";
import { env } from "@/server/env";
import { listPartners } from "@/server/partners/service";

/** Licensed insurers and crowdfunding platforms: nothing can be sold or funded before this check. */
export default async function Page() {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("partners");
  const to = await getTranslations("orgTypes");
  const partners = await listPartners(actor);
  const base = env().APP_URL.replace(/\/$/, "");
  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      {partners.length ? (
        <div className="space-y-6">
          {partners.map((p) => {
            const type = p.type as "INSURER" | "CROWDFUND_PARTNER";
            const path = type === "INSURER" ? "insurance" : "crowdfunding";
            return (
              <Card key={p.id}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    {p.name}
                    <StatusBadge tone={p.licenceVerifiedAt ? "success" : "warning"}>
                      {p.licenceVerifiedAt ? t("licensed") : t("notLicensed")}
                    </StatusBadge>
                  </CardTitle>
                  <CardDescription>{to(type)}</CardDescription>
                </CardHeader>
                <CardContent>
                  <PartnerForm
                    orgId={p.id}
                    type={type}
                    hasSecret={p.hasWebhookSecret}
                    webhookUrl={`${base}/api/webhooks/${path}/${p.id}`}
                    initial={{
                      licenceNo: p.licenceNo ?? "",
                      licenceChecked: !!p.licenceVerifiedAt,
                      fundingProvider: p.fundingProvider ?? "",
                      fundingAccount: p.fundingAccount ?? "",
                      checkoutUrl: p.checkoutUrl ?? "",
                    }}
                  />
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState icon={HandshakeIcon} title={t("none")} description={t("noneHint")} />
      )}
    </>
  );
}
