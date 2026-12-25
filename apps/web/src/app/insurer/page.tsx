import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CloudRainIcon } from "lucide-react";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { InsuranceReport } from "@/components/insurance/report";
import { HomeCharts } from "@/components/analytics/analytics-page";
import { requirePortal } from "@/server/auth/actor";

export default async function InsurerHome() {
  const { actor, context } = await requirePortal("/insurer");
  const t = await getTranslations("insurance");
  return (
    <>
      <PageHeader
        title={t("reportTitle")}
        description={context.orgName ?? undefined}
        actions={
          actor.role === "INSURER" ? (
            <Button asChild>
              <Link href="/insurer/readings">
                <CloudRainIcon /> {t("enterReadings")}
              </Link>
            </Button>
          ) : null
        }
      />
      <div className="mb-6">
        <HomeCharts
          actor={actor}
          picks={[
            ["insurance", 0],
            ["insurance", 1],
          ]}
          href="/insurer/analytics"
        />
      </div>
      <InsuranceReport actor={actor} />
    </>
  );
}
