import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PlusIcon } from "lucide-react";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { Button } from "@agrilink/ui/components/button";
import { DataList } from "@/components/data-list";
import { ProductSwitch } from "@/components/insurance/insurer-client";
import { InsuranceReport } from "@/components/insurance/report";
import { formatDate } from "@/lib/format";
import { requirePortal } from "@/server/auth/actor";
import { listInsuranceProducts } from "@/server/insurance/products";

export default async function Page() {
  const { actor } = await requirePortal("/admin");
  const t = await getTranslations("insurance");
  const products = await listInsuranceProducts(actor);
  return (
    <>
      <PageHeader
        title={t("adminTitle")}
        description={t("adminHint")}
        actions={
          <Button asChild>
            <Link href="/admin/insurance/new">
              <PlusIcon /> {t("newProduct")}
            </Link>
          </Button>
        }
      />
      <div className="mb-8">
        <DataList
          empty={t("noProducts")}
          heads={[
            [t("product")],
            [t("insurer")],
            [t("enrolBy")],
            [t("coverLabel")],
            [t("policies"), true],
            [t("onSale")],
          ]}
          rows={products.map((p) => ({
            key: p.id,
            cells: [
              <Link
                key="n"
                href={`/admin/insurance/${p.id}`}
                className="text-primary font-semibold hover:underline"
              >
                {p.name}
              </Link>,
              p.insurerOrg.name,
              formatDate(p.enrolBy),
              `${formatDate(p.coverFrom)} – ${formatDate(p.coverTo)}`,
              p._count.policies,
              <ProductSwitch
                key="s"
                id={p.id}
                active={p.active}
                label={t("onSaleLabel", { name: p.name })}
              />,
            ],
          }))}
        />
      </div>
      <InsuranceReport actor={actor} />
    </>
  );
}
