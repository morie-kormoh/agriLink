import type { Metadata } from "next";
import { MarketShell } from "@/components/market/market-shell";

export const metadata: Metadata = {
  title: { default: "SaloneFarm Market", template: "%s · SaloneFarm Market" },
  description:
    "Farm inputs from verified agro-dealers and produce from Sierra Leone's co-ops. Pay with Orange Money, Africell Money or Qcell Money.",
};

export default function MarketLayout({ children }: { children: React.ReactNode }) {
  return <MarketShell>{children}</MarketShell>;
}
