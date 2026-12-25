import { getTranslations } from "next-intl/server";
import { PageHeader } from "@agrilink/ui/components/blocks";
import { PaymentAccountSection } from "@/components/payments/payment-account";
import { requirePortal } from "@/server/auth/actor";

export default async function Page() {
  const { actor, context } = await requirePortal("/insurer");
  const t = await getTranslations("insurance");
  return (
    <>
      <PageHeader title={t("accountTitle")} description={t("accountHint")} />
      {context.orgId ? <PaymentAccountSection actor={actor} /> : null}
    </>
  );
}
