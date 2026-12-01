import { v1 } from "@/server/api/v1";
import { removeFromCart, setCartQty } from "@/server/market/cart";

/** PATCH /market/cart/items/{productId} {qty} */
export const PATCH = v1<{ productId: string }>(async ({ current, params, body }) => {
  const b = (await body()) as { qty: number | string };
  await setCartQty({ userId: current.user.id }, { productId: params.productId, qty: b.qty });
  return { data: { ok: true } };
});

/** DELETE /market/cart/items/{productId} */
export const DELETE = v1<{ productId: string }>(async ({ current, params }) => {
  await removeFromCart({ userId: current.user.id }, params.productId);
  return { data: { ok: true } };
});
