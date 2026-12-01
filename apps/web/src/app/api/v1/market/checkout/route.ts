import { v1 } from "@/server/api/v1";
import { AppError } from "@/server/errors";
import { marketUserFromCurrent } from "@/server/market/actor";
import { placeOrders } from "@/server/market/checkout";

/** POST /market/checkout — Idempotency-Key header required. One order per seller. */
export const POST = v1(
  async ({ current, body, request }) => {
    const key = request.headers.get("idempotency-key");
    if (!key) throw new AppError("VALIDATION", "Idempotency-Key header is required.");
    const input = (await body()) as Record<string, unknown>;
    return {
      data: await placeOrders(marketUserFromCurrent(current), {
        ...(input as Parameters<typeof placeOrders>[1]),
        idempotencyKey: key,
      }),
    };
  },
  { status: 201 },
);
