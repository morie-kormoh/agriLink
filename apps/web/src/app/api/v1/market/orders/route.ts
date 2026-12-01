import { v1 } from "@/server/api/v1";
import { marketUserFromCurrent } from "@/server/market/actor";
import { listCustomerOrders } from "@/server/market/orders";

/** GET /market/orders — my orders. */
export const GET = v1(async ({ current }) => ({
  data: (await listCustomerOrders(marketUserFromCurrent(current))).map((o) => ({
    ...o,
    pickupCodeHash: undefined,
  })),
}));
