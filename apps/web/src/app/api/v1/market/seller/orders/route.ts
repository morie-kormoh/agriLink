import { v1 } from "@/server/api/v1";
import { SELLER_TABS, type SellerTab, listSellerOrders } from "@/server/market/orders";

/** GET /market/seller/orders?tab=new|preparing|ready|done|cancelled */
export const GET = v1(async ({ current, query }) => {
  const t = query.get("tab") ?? "new";
  const tab = (t in SELLER_TABS ? t : "new") as SellerTab;
  const r = await listSellerOrders(current.actor, tab);
  return {
    data: r.orders.map((o) => ({ ...o, pickupCodeHash: undefined })),
    meta: { counts: r.tabCounts },
  };
});
