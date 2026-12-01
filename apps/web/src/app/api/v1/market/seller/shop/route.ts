import { v1 } from "@/server/api/v1";
import { saveShop, shopFor } from "@/server/market/sellers";

/** GET /market/seller/shop — the organisation's shop. */
export const GET = v1(async ({ current }) => ({ data: await shopFor(current.actor) }));

/** POST /market/seller/shop — open the shop (pending approval) or update it. */
export const POST = v1(async ({ current, body }) => ({
  data: await saveShop(current.actor, (await body()) as Parameters<typeof saveShop>[1]),
}));
