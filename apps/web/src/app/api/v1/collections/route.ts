import { v1 } from "@/server/api/v1";
import { createCollection, listCollections } from "@/server/payments/collections";

const view = (c: Awaited<ReturnType<typeof createCollection>>) => ({
  ref: c.ref,
  purpose: c.purpose,
  targetId: c.targetId,
  amountLe: c.amountLe.toFixed(2),
  status: c.status,
  checkoutUrl: c.checkoutUrl,
  createdAt: c.createdAt,
  completedAt: c.completedAt,
});

/** GET /collections — pay-ins (farmer: own; staff: to their organisation). */
export const GET = v1(async ({ current, query }) => ({
  data: (
    await listCollections(current.actor, { farmerId: query.get("farmerId") ?? undefined })
  ).map(view),
}));

/** POST /collections — TenkiPay pay link for a loan repayment or group contribution (sent by SMS). */
export const POST = v1(
  async ({ current, body }) => ({
    data: view(
      await createCollection(
        current.actor,
        (await body()) as Parameters<typeof createCollection>[1],
      ),
    ),
  }),
  { status: 201 },
);
