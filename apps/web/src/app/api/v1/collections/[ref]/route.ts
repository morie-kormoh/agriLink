import { v1 } from "@/server/api/v1";
import { refreshCollection } from "@/server/payments/collections";

/** GET /collections/{ref} — status, re-checked with TenkiPay when still pending. */
export const GET = v1<{ ref: string }>(async ({ current, params }) => {
  const c = await refreshCollection(current.actor, params.ref);
  return {
    data: {
      ref: c.ref,
      purpose: c.purpose,
      amountLe: c.amountLe.toFixed(2),
      status: c.status,
      checkoutUrl: c.checkoutUrl,
      applied: !!c.appliedAt,
      lastError: c.lastError,
    },
  };
});
