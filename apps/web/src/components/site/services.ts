import {
  BanknoteIcon,
  CloudRainIcon,
  HandCoinsIcon,
  HandHeartIcon,
  IdCardIcon,
  type LucideIcon,
  NotebookPenIcon,
  PiggyBankIcon,
  ShieldCheckIcon,
  ShoppingBasketIcon,
} from "lucide-react";

/** What SaloneFarm offers, in the order a farmer meets it. Texts: `siteServices.items.<key>`. */
export const SERVICES = [
  { key: "register", icon: IdCardIcon },
  { key: "payments", icon: BanknoteIcon },
  { key: "records", icon: NotebookPenIcon },
  { key: "savings", icon: PiggyBankIcon },
  { key: "passport", icon: ShieldCheckIcon },
  { key: "loans", icon: HandCoinsIcon },
  { key: "insurance", icon: CloudRainIcon },
  { key: "crowdfunding", icon: HandHeartIcon, href: "/fund", link: "openFund" },
  { key: "market", icon: ShoppingBasketIcon, href: "/market", link: "openMarket" },
] as const satisfies { key: string; icon: LucideIcon; href?: string; link?: string }[];
