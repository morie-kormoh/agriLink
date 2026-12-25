import { useTranslations } from "next-intl";
import { SectionTabs } from "@/components/link-tabs";

const TABS = [
  ["shops", "/admin/market", "shops"],
  ["products", "/admin/market/products", "listings"],
  ["orders", "/admin/market/orders", "orders"],
] as const;

/** Shops, listings and orders are one place in the admin menu. */
export function MarketTabs({ current }: { current: (typeof TABS)[number][0] }) {
  const t = useTranslations("market.admin");
  return (
    <SectionTabs
      label={t("sections")}
      items={TABS.map(([key, href, label]) => ({
        href,
        label: t(label),
        current: key === current,
      }))}
    />
  );
}
