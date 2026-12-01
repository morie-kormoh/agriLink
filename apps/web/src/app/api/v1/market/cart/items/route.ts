import { v1 } from "@/server/api/v1";
import { addToCart } from "@/server/market/cart";

/** POST /market/cart/items {productId, qty} */
export const POST = v1(
  async ({ current, body }) => ({
    data: {
      count: await addToCart(
        { userId: current.user.id },
        (await body()) as Parameters<typeof addToCart>[1],
      ),
    },
  }),
  { status: 201 },
);
