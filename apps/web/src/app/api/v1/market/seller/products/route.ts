import { v1 } from "@/server/api/v1";
import { createProduct, listShopProducts } from "@/server/market/products";

/** GET /market/seller/products */
export const GET = v1(async ({ current }) => ({ data: await listShopProducts(current.actor) }));

/** POST /market/seller/products — new listing (draft). */
export const POST = v1(
  async ({ current, body }) => ({
    data: await createProduct(current.actor, (await body()) as Parameters<typeof createProduct>[1]),
  }),
  { status: 201 },
);
