import { reasonSchema } from "@agrilink/validation";
import { v1 } from "@/server/api/v1";
import { marketUserFromCurrent } from "@/server/market/actor";
import { customerCancelOrder } from "@/server/market/orders";

/** POST /market/orders/{ref}/cancel {reason} — before the seller starts preparing. */
export const POST = v1<{ ref: string }>(async ({ current, params, body }) => {
  const { reason } = reasonSchema.parse(await body());
  await customerCancelOrder(marketUserFromCurrent(current), params.ref, reason);
  return { data: { ok: true } };
});
