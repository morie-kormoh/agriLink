import { v1 } from "@/server/api/v1";
import { marketUserFromCurrent } from "@/server/market/actor";
import { getCustomerOrder } from "@/server/market/orders";

/** GET /market/orders/{ref} */
export const GET = v1<{ ref: string }>(async ({ current, params }) => {
  const { order, checkoutUrl } = await getCustomerOrder(marketUserFromCurrent(current), params.ref);
  return { data: { ...order, pickupCodeHash: undefined, checkoutUrl } };
});
