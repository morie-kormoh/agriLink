import { AppError } from "@/server/errors";
import { v1 } from "@/server/api/v1";
import { setProductStatus, updateProduct } from "@/server/market/products";

/** PATCH /market/seller/products/{id} — edit, or {status: ACTIVE|PAUSED|ARCHIVED}. */
export const PATCH = v1<{ id: string }>(async ({ current, params, body }) => {
  const b = (await body()) as Record<string, unknown>;
  if (typeof b.status === "string" && Object.keys(b).length === 1) {
    if (!["ACTIVE", "PAUSED", "ARCHIVED"].includes(b.status))
      throw new AppError("VALIDATION", "Unknown status.");
    return {
      data: await setProductStatus(
        current.actor,
        params.id,
        b.status as "ACTIVE" | "PAUSED" | "ARCHIVED",
      ),
    };
  }
  return {
    data: await updateProduct(current.actor, params.id, b as Parameters<typeof updateProduct>[2]),
  };
});
