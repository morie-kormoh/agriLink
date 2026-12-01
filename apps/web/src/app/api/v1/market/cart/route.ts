import { v1 } from "@/server/api/v1";
import { getCart } from "@/server/market/cart";

/** GET /market/cart — the signed-in person's cart, grouped by seller. */
export const GET = v1(async ({ current }) => {
  const cart = await getCart({ userId: current.user.id });
  return {
    data: {
      count: cart.count,
      ready: cart.ready,
      totalLe: cart.totalLe.toFixed(2),
      groups: cart.groups.map((g) => ({
        seller: { id: g.seller.id, displayName: g.seller.displayName, slug: g.seller.slug },
        subtotalLe: g.subtotalLe.toFixed(2),
        lines: g.lines,
      })),
    },
  };
});
