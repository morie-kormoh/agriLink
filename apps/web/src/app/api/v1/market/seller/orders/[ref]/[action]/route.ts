import { pickupCodeSchema, reasonSchema } from "@agrilink/validation";
import { v1 } from "@/server/api/v1";
import { AppError } from "@/server/errors";
import {
  advanceOrder,
  completeWithCode,
  confirmRefund,
  sellerCancelOrder,
} from "@/server/market/orders";

/** POST /market/seller/orders/{ref}/{preparing|ready|complete|cancel|refund} */
export const POST = v1<{ ref: string; action: string }>(async ({ current, params, body }) => {
  const { ref, action } = params;
  if (action === "preparing") await advanceOrder(current.actor, ref, "PREPARING");
  else if (action === "ready") await advanceOrder(current.actor, ref, "READY");
  else if (action === "complete")
    await completeWithCode(current.actor, ref, pickupCodeSchema.parse(await body()));
  else if (action === "cancel")
    await sellerCancelOrder(current.actor, ref, reasonSchema.parse(await body()).reason);
  else if (action === "refund")
    await confirmRefund(current.actor, ref, reasonSchema.parse(await body()).reason);
  else throw new AppError("NOT_FOUND", "Unknown action.");
  return { data: { ok: true } };
});
