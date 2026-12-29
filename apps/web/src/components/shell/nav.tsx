import { getTranslations } from "next-intl/server";
import {
  BanknoteIcon,
  BookOpenTextIcon,
  CalendarRangeIcon,
  FileTextIcon,
  MessageSquareTextIcon,
  SmartphoneIcon,
  CoinsIcon,
  NotebookPenIcon,
  PackageIcon,
  ScaleIcon,
  Settings2Icon,
  ShieldAlertIcon,
  StoreIcon,
  TagIcon,
  CopyIcon,
  FileUpIcon,
  IdCardIcon,
  LayoutDashboardIcon,
  RefreshCwIcon,
  ScrollTextIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  UsersIcon,
  Building2Icon,
  UserCogIcon,
  PiggyBankIcon,
  GaugeIcon,
  HandCoinsIcon,
  InboxIcon,
  PackageSearchIcon,
  ShieldCheckIcon as ConsentIcon,
  TicketIcon,
  StoreIcon as ShopIcon,
  LandmarkIcon,
  ReceiptIcon,
  UsersRoundIcon,
  ShoppingBasketIcon,
  UmbrellaIcon,
  CloudRainIcon,
  SproutIcon,
  HandshakeIcon,
  ChartColumnIcon,
  HandHeartIcon,
  LifeBuoyIcon,
  WalletIcon,
  GlobeIcon,
  MessageCircleIcon,
} from "lucide-react";
import type { Role } from "@agrilink/db/enums";
import { ROLE_HOME } from "@agrilink/validation/permissions";
import { isMvpMode } from "@/server/demo/flags";
import { groupNav } from "./nav-groups";
import type { NavGroup, NavItem } from "./nav-list";

/**
 * MVP_MODE: only the screens in the demo story (docs/mvp/scope.md). Other pages still work by URL.
 * Roles not listed keep their full menu.
 */
const MVP_MENU: Partial<Record<Role, string[]>> = {
  COOP_STAFF: [
    "/coop",
    "/coop/collections/new",
    "/coop/collections",
    "/coop/payments",
    "/coop/market",
  ],
  COOP_ADMIN: [
    "/coop",
    "/coop/collections/new",
    "/coop/collections",
    "/coop/payments",
    "/coop/members",
    "/coop/market",
  ],
  FARMER: ["/farmer", "/farmer/payments", "/farmer/savings", "/farmer/passport", "/farmer/loans"],
  LENDER_ADMIN: ["/lender", "/lender/applications", "/lender/loans"],
  LENDER_OFFICER: ["/lender", "/lender/applications", "/lender/loans"],
  AGRO_DEALER: ["/dealer", "/dealer/redeem", "/dealer/settlements", "/dealer/market"],
};

/** Navigation per role (portal), grouped by feature. */
export async function navFor(role: Role): Promise<{ title: string; groups: NavGroup[] }> {
  const t = await getTranslations();
  const full = await fullNavFor(role);
  // Everyone can write to the SaloneFarm team; admins have the inbox in their own list.
  if (role !== "SUPER_ADMIN") {
    full.items.push({ href: "/messages", label: t("nav.messages"), icon: <MessageCircleIcon /> });
  }
  const allow = isMvpMode() ? MVP_MENU[role] : undefined;
  const items = allow ? full.items.filter((i) => allow.includes(i.href)) : full.items;
  return {
    title: full.title,
    groups: groupNav(ROLE_HOME[role], items).map((g) => ({
      key: g.key,
      label: g.key ? t(`navGroups.${g.key}`) : null,
      items: g.items,
    })),
  };
}

async function fullNavFor(role: Role): Promise<{ title: string; items: NavItem[] }> {
  const t = await getTranslations();
  const title = t(`roles.${role}`);
  switch (role) {
    case "AGENT":
      return {
        title,
        items: [
          { href: "/agent", label: t("nav.dashboard"), icon: <LayoutDashboardIcon />, exact: true },
          { href: "/agent/analytics", label: t("nav.analytics"), icon: <ChartColumnIcon /> },
          { href: "/agent/farmers/new", label: t("nav.registerFarmer"), icon: <UserPlusIcon /> },
          { href: "/agent/farmers", label: t("nav.farmers"), icon: <UsersIcon />, exact: true },
          { href: "/agent/sync", label: t("nav.sync"), icon: <RefreshCwIcon /> },
        ],
      };
    case "COOP_ADMIN":
    case "COOP_STAFF": {
      const admin = role === "COOP_ADMIN";
      return {
        title,
        items: [
          { href: "/coop", label: t("nav.dashboard"), icon: <LayoutDashboardIcon />, exact: true },
          ...(admin
            ? [{ href: "/coop/analytics", label: t("nav.analytics"), icon: <ChartColumnIcon /> }]
            : []),
          { href: "/coop/members", label: t("nav.members"), icon: <UsersIcon />, exact: true },
          { href: "/coop/members/new", label: t("nav.registerFarmer"), icon: <UserPlusIcon /> },
          { href: "/coop/collections/new", label: t("nav.recordPurchase"), icon: <ScaleIcon /> },
          {
            href: "/coop/collections",
            label: t("nav.collections"),
            icon: <PackageIcon />,
            exact: true,
          },
          { href: "/coop/payments", label: t("nav.payments"), icon: <BanknoteIcon /> },
          { href: "/coop/seasons", label: t("nav.seasons"), icon: <CalendarRangeIcon /> },
          { href: "/coop/groups", label: t("nav.groups"), icon: <UsersRoundIcon /> },
          { href: "/coop/market", label: t("nav.market"), icon: <ShoppingBasketIcon /> },
          { href: "/coop/campaigns", label: t("nav.campaigns"), icon: <SproutIcon /> },
          { href: "/coop/pledges", label: t("nav.pledges"), icon: <HandHeartIcon /> },
          { href: "/coop/repayments", label: t("nav.repayments"), icon: <WalletIcon /> },
          ...(admin
            ? [
                { href: "/coop/disputes", label: t("nav.disputes"), icon: <ShieldAlertIcon /> },
                { href: "/coop/prices", label: t("nav.prices"), icon: <TagIcon /> },
                { href: "/coop/members/import", label: t("nav.import"), icon: <FileUpIcon /> },
                {
                  href: "/coop/members/duplicates",
                  label: t("nav.duplicates"),
                  icon: <CopyIcon />,
                },
                { href: "/coop/settings", label: t("nav.tradeSettings"), icon: <Settings2Icon /> },
                { href: "/settings/team", label: t("nav.team"), icon: <UserCogIcon /> },
              ]
            : [{ href: "/coop/prices", label: t("nav.prices"), icon: <TagIcon /> }]),
        ],
      };
    }
    case "SUPER_ADMIN":
      return {
        title,
        items: [
          { href: "/admin", label: t("nav.dashboard"), icon: <LayoutDashboardIcon />, exact: true },
          { href: "/admin/analytics", label: t("nav.analytics"), icon: <ChartColumnIcon /> },
          { href: "/admin/messages", label: t("nav.messages"), icon: <MessageCircleIcon /> },
          { href: "/admin/farmers", label: t("nav.farmers"), icon: <UsersIcon /> },
          { href: "/admin/users", label: t("nav.users"), icon: <UserCogIcon /> },
          { href: "/admin/organizations", label: t("nav.organizations"), icon: <Building2Icon /> },
          { href: "/admin/payments", label: t("nav.payments"), icon: <BanknoteIcon /> },
          { href: "/admin/reconciliation", label: t("nav.reconciliation"), icon: <CoinsIcon /> },
          { href: "/admin/dealers", label: t("nav.dealers"), icon: <ShopIcon /> },
          { href: "/admin/market", label: t("nav.market"), icon: <ShoppingBasketIcon /> },
          { href: "/admin/partners", label: t("nav.partners"), icon: <HandshakeIcon /> },
          { href: "/admin/insurance", label: t("nav.insurance"), icon: <UmbrellaIcon /> },
          { href: "/admin/campaigns", label: t("nav.campaigns"), icon: <SproutIcon /> },
          { href: "/admin/pledges", label: t("nav.pledges"), icon: <HandHeartIcon /> },
          { href: "/admin/problems", label: t("nav.problems"), icon: <LifeBuoyIcon /> },
          { href: "/admin/repayments", label: t("nav.repayments"), icon: <WalletIcon /> },
          { href: "/admin/notifications", label: t("nav.smsLog"), icon: <MessageSquareTextIcon /> },
          { href: "/admin/templates", label: t("nav.templates"), icon: <FileTextIcon /> },
          { href: "/admin/ussd", label: t("nav.ussd"), icon: <SmartphoneIcon /> },
          { href: "/admin/site", label: t("nav.website"), icon: <GlobeIcon /> },
          { href: "/admin/audit", label: t("nav.audit"), icon: <ScrollTextIcon /> },
          { href: "/api/v1/docs", label: t("nav.apiDocs"), icon: <BookOpenTextIcon /> },
        ],
      };
    case "FARMER":
      return {
        title,
        items: [
          { href: "/farmer", label: t("nav.myProfile"), icon: <IdCardIcon />, exact: true },
          { href: "/farmer/sales", label: t("nav.sales"), icon: <StoreIcon /> },
          { href: "/farmer/payments", label: t("nav.statement"), icon: <BanknoteIcon /> },
          { href: "/farmer/records", label: t("nav.records"), icon: <NotebookPenIcon /> },
          { href: "/farmer/savings", label: t("nav.savings"), icon: <PiggyBankIcon /> },
          { href: "/farmer/passport", label: t("nav.passport"), icon: <GaugeIcon /> },
          { href: "/farmer/loans", label: t("nav.loans"), icon: <HandCoinsIcon /> },
          { href: "/farmer/insurance", label: t("nav.insurance"), icon: <UmbrellaIcon /> },
          { href: "/settings/security", label: t("nav.security"), icon: <ShieldCheckIcon /> },
        ],
      };
    case "BUYER_ADMIN":
    case "BUYER_STAFF": {
      const admin = role === "BUYER_ADMIN";
      return {
        title,
        items: [
          { href: "/buyer", label: t("nav.dashboard"), icon: <LayoutDashboardIcon />, exact: true },
          ...(admin
            ? [{ href: "/buyer/analytics", label: t("nav.analytics"), icon: <ChartColumnIcon /> }]
            : []),
          { href: "/buyer/collections/new", label: t("nav.recordPurchase"), icon: <ScaleIcon /> },
          {
            href: "/buyer/collections",
            label: t("nav.collections"),
            icon: <PackageIcon />,
            exact: true,
          },
          { href: "/buyer/payments", label: t("nav.payments"), icon: <BanknoteIcon /> },
          { href: "/buyer/suppliers", label: t("nav.suppliers"), icon: <UsersIcon /> },
          { href: "/buyer/prices", label: t("nav.prices"), icon: <TagIcon /> },
          ...(admin
            ? [
                { href: "/buyer/disputes", label: t("nav.disputes"), icon: <ShieldAlertIcon /> },
                { href: "/buyer/settings", label: t("nav.tradeSettings"), icon: <Settings2Icon /> },
                { href: "/settings/team", label: t("nav.team"), icon: <UserCogIcon /> },
              ]
            : []),
        ],
      };
    }
    case "LENDER_ADMIN":
    case "LENDER_OFFICER": {
      const admin = role === "LENDER_ADMIN";
      return {
        title,
        items: [
          {
            href: "/lender",
            label: t("nav.portfolio"),
            icon: <LayoutDashboardIcon />,
            exact: true,
          },
          ...(admin
            ? [{ href: "/lender/analytics", label: t("nav.analytics"), icon: <ChartColumnIcon /> }]
            : []),
          { href: "/lender/applications", label: t("nav.applications"), icon: <InboxIcon /> },
          { href: "/lender/loans", label: t("nav.allLoans"), icon: <HandCoinsIcon /> },
          { href: "/lender/farmers", label: t("nav.lenderFarmers"), icon: <UsersIcon /> },
          { href: "/lender/consents", label: t("nav.consents"), icon: <ConsentIcon /> },
          { href: "/lender/products", label: t("nav.products"), icon: <PackageSearchIcon /> },
          { href: "/lender/savings", label: t("nav.custodian"), icon: <PiggyBankIcon /> },
          { href: "/lender/campaigns", label: t("nav.campaigns"), icon: <SproutIcon /> },
          { href: "/lender/repayments", label: t("nav.repayments"), icon: <WalletIcon /> },
          ...(admin
            ? [
                { href: "/lender/settings", label: t("nav.institution"), icon: <LandmarkIcon /> },
                { href: "/settings/team", label: t("nav.team"), icon: <UserCogIcon /> },
              ]
            : []),
        ],
      };
    }
    case "AGRO_DEALER":
      return {
        title,
        items: [
          {
            href: "/dealer",
            label: t("nav.dashboard"),
            icon: <LayoutDashboardIcon />,
            exact: true,
          },
          { href: "/dealer/analytics", label: t("nav.analytics"), icon: <ChartColumnIcon /> },
          { href: "/dealer/redeem", label: t("nav.redeem"), icon: <TicketIcon /> },
          { href: "/dealer/catalogue", label: t("nav.catalogue"), icon: <PackageIcon /> },
          { href: "/dealer/settlements", label: t("nav.settlements"), icon: <ReceiptIcon /> },
          { href: "/dealer/market", label: t("nav.market"), icon: <ShoppingBasketIcon /> },
          { href: "/dealer/profile", label: t("nav.shopProfile"), icon: <ShopIcon /> },
        ],
      };
    case "INSURER":
      return {
        title,
        items: [
          {
            href: "/insurer",
            label: t("nav.dashboard"),
            icon: <LayoutDashboardIcon />,
            exact: true,
          },
          { href: "/insurer/analytics", label: t("nav.analytics"), icon: <ChartColumnIcon /> },
          { href: "/insurer/readings", label: t("nav.readings"), icon: <CloudRainIcon /> },
          { href: "/insurer/policies", label: t("nav.policies"), icon: <UmbrellaIcon /> },
          { href: "/insurer/settings", label: t("nav.payoutAccount"), icon: <LandmarkIcon /> },
        ],
      };
    case "FUNDING_PARTNER":
      return {
        title,
        items: [
          {
            href: "/partner",
            label: t("nav.dashboard"),
            icon: <LayoutDashboardIcon />,
            exact: true,
          },
          { href: "/partner/campaigns", label: t("nav.campaigns"), icon: <SproutIcon /> },
          { href: "/partner/pledges", label: t("nav.pledges"), icon: <HandHeartIcon /> },
          { href: "/partner/problems", label: t("nav.problems"), icon: <LifeBuoyIcon /> },
          { href: "/partner/repayments", label: t("nav.repayments"), icon: <WalletIcon /> },
          { href: "/partner/analytics", label: t("nav.analytics"), icon: <ChartColumnIcon /> },
        ],
      };
    default: {
      const home = ROLE_HOME[role];
      return {
        title,
        items: [
          { href: home, label: t("nav.dashboard"), icon: <LayoutDashboardIcon />, exact: true },
        ],
      };
    }
  }
}
