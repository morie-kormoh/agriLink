import { useTranslations } from "next-intl";
import { SectionTabs } from "@/components/link-tabs";

const TABS = [
  ["payments", "/admin/payments"],
  ["instructions", "/admin/payments/instructions"],
  ["reconciliation", "/admin/reconciliation"],
] as const;

/** What was paid, what is on its way, and whether the provider agrees. */
export function PaymentTabs({ current }: { current: (typeof TABS)[number][0] }) {
  const t = useTranslations("nav");
  return (
    <SectionTabs
      label={t("payments")}
      items={TABS.map(([key, href]) => ({ href, label: t(key), current: key === current }))}
    />
  );
}
