import { v1 } from "@/server/api/v1";
import { quoteBatch } from "@/server/payments/service";

/** GET /batches/{id}/quote — total, TenkiPay fees and the payer's balance before approving. */
export const GET = v1<{ id: string }>(async ({ current, params }) => ({
  data: await quoteBatch(current.actor, params.id),
}));
