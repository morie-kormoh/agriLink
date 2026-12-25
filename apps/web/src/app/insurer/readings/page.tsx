import { getTranslations } from "next-intl/server";
import { CloudRainIcon } from "lucide-react";
import { EmptyState, PageHeader } from "@agrilink/ui/components/blocks";
import { Card, CardContent } from "@agrilink/ui/components/card";
import { ReadingsForm } from "@/components/insurance/insurer-client";
import { requirePortal } from "@/server/auth/actor";
import { listInsuranceProducts } from "@/server/insurance/products";

export default async function Page() {
  const { actor } = await requirePortal("/insurer");
  const t = await getTranslations("insurance");
  const products = actor.role === "INSURER" ? await listInsuranceProducts(actor) : [];
  return (
    <>
      <PageHeader title={t("enterReadings")} description={t("readingsHint")} />
      {products.length ? (
        <Card>
          <CardContent className="pt-6">
            <ReadingsForm products={products.map((p) => ({ id: p.id, name: p.name }))} />
          </CardContent>
        </Card>
      ) : (
        <EmptyState icon={CloudRainIcon} title={t("noProducts")} />
      )}
    </>
  );
}
