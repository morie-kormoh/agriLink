import { PaymentTabs } from "@/components/payments/admin-tabs";
import { PaymentsPage } from "@/components/trade/pages";
import { requirePortal } from "@/server/auth/actor";

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { actor } = await requirePortal("/admin");
  return (
    <PaymentsPage
      actor={actor}
      basePath="/admin/payments"
      searchParams={await searchParams}
      tabs={<PaymentTabs current="payments" />}
    />
  );
}
