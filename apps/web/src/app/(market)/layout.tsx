import type { Metadata } from "next";
import { MarketShell } from "@/components/market/market-shell";

export const metadata: Metadata = {
  title: { default: "AgriLink Market", template: "%s · AgriLink Market" },
  description:
    "Farm inputs from verified agro-dealers and produce from Sierra Leone's co-ops. Pay with Orange Money, Africell Money or Qcell Money.",
};

export default function MarketLayout({ children }: { children: React.ReactNode }) {
  return <MarketShell>{children}</MarketShell>;
}
