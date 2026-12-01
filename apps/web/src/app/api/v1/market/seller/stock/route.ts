import { v1 } from "@/server/api/v1";
import { addStockFromBatch, adjustStock } from "@/server/market/stock";

/** POST /market/seller/stock — {productId, batchId, qty} (co-op) or {productId, type, qty, note}. */
export const POST = v1(
  async ({ current, body }) => {
    const b = (await body()) as Record<string, unknown>;
    if (b.batchId)
      return {
        data: await addStockFromBatch(current.actor, b as Parameters<typeof addStockFromBatch>[1]),
      };
    return { data: await adjustStock(current.actor, b as Parameters<typeof adjustStock>[1]) };
  },
  { status: 201 },
);
