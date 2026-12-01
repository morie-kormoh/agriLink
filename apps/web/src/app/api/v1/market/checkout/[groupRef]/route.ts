import { v1 } from "@/server/api/v1";
import { marketUserFromCurrent } from "@/server/market/actor";
import { getCheckoutGroup } from "@/server/market/orders";

/** GET /market/checkout/{groupRef} — the orders of one checkout and their payment links. */
export const GET = v1<{ groupRef: string }>(async ({ current, params }) => ({
  data: (await getCheckoutGroup(marketUserFromCurrent(current), params.groupRef)).map((x) => ({
    ...x.order,
    pickupCodeHash: undefined,
    checkoutUrl: x.checkoutUrl,
  })),
}));
