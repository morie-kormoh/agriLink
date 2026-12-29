/**
 * Sidebar groups: which pages belong together, in the order they are shown. Pages that are not
 * listed (dashboard, analytics) stay at the top without a heading. Names: `navGroups` in the messages.
 */
export type NavGroupKey =
  | "people"
  | "trade"
  | "payments"
  | "farm"
  | "vouchers"
  | "shop"
  | "finance"
  | "loans"
  | "insurance"
  | "crowdfunding"
  | "partners"
  | "messages"
  | "settings"
  | "system"
  | "help";

const GROUPS: Record<string, [NavGroupKey, string[]][]> = {
  "/admin": [
    ["people", ["/admin/farmers", "/admin/users", "/admin/organizations"]],
    ["payments", ["/admin/payments", "/admin/reconciliation"]],
    ["trade", ["/admin/market", "/admin/dealers"]],
    [
      "crowdfunding",
      ["/admin/campaigns", "/admin/pledges", "/admin/problems", "/admin/repayments"],
    ],
    ["partners", ["/admin/insurance", "/admin/partners"]],
    [
      "messages",
      ["/admin/messages", "/admin/notifications", "/admin/templates", "/admin/ussd", "/admin/site"],
    ],
    ["system", ["/admin/audit", "/api/v1/docs"]],
  ],
  "/agent": [["people", ["/agent/farmers/new", "/agent/farmers", "/agent/sync"]]],
  "/coop": [
    [
      "trade",
      [
        "/coop/collections/new",
        "/coop/collections",
        "/coop/market",
        "/coop/prices",
        "/coop/seasons",
        "/coop/disputes",
      ],
    ],
    ["payments", ["/coop/payments", "/coop/groups"]],
    [
      "people",
      ["/coop/members", "/coop/members/new", "/coop/members/import", "/coop/members/duplicates"],
    ],
    ["crowdfunding", ["/coop/campaigns", "/coop/pledges", "/coop/repayments"]],
    ["settings", ["/coop/settings", "/settings/team"]],
  ],
  "/farmer": [
    ["farm", ["/farmer/sales", "/farmer/records"]],
    ["payments", ["/farmer/payments", "/farmer/savings"]],
    ["finance", ["/farmer/passport", "/farmer/loans", "/farmer/insurance"]],
    ["settings", ["/settings/security"]],
  ],
  "/buyer": [
    [
      "trade",
      [
        "/buyer/collections/new",
        "/buyer/collections",
        "/buyer/suppliers",
        "/buyer/prices",
        "/buyer/disputes",
      ],
    ],
    ["payments", ["/buyer/payments"]],
    ["settings", ["/buyer/settings", "/settings/team"]],
  ],
  "/lender": [
    ["loans", ["/lender/applications", "/lender/loans", "/lender/products", "/lender/savings"]],
    ["people", ["/lender/farmers", "/lender/consents"]],
    ["crowdfunding", ["/lender/campaigns", "/lender/repayments"]],
    ["settings", ["/lender/settings", "/settings/team"]],
  ],
  "/dealer": [
    ["vouchers", ["/dealer/redeem", "/dealer/settlements"]],
    ["shop", ["/dealer/catalogue", "/dealer/market", "/dealer/profile"]],
  ],
  "/insurer": [
    ["insurance", ["/insurer/policies", "/insurer/readings"]],
    ["settings", ["/insurer/settings"]],
  ],
  "/partner": [
    [
      "crowdfunding",
      ["/partner/campaigns", "/partner/pledges", "/partner/problems", "/partner/repayments"],
    ],
  ],
};

/** Split a portal's menu into its groups. `home` is the portal's first page, e.g. "/admin". */
export function groupNav<T extends { href: string }>(
  home: string,
  items: T[],
): { key: NavGroupKey | null; items: T[] }[] {
  const groups: [NavGroupKey, string[]][] = [...(GROUPS[home] ?? []), ["help", ["/messages"]]];
  const grouped = new Set(groups.flatMap(([, hrefs]) => hrefs));
  return [
    { key: null, items: items.filter((i) => !grouped.has(i.href)) },
    ...groups.map(([key, hrefs]) => ({
      key,
      items: hrefs.flatMap((h) => items.filter((i) => i.href === h)),
    })),
  ].filter((g) => g.items.length > 0);
}
