import { queryObject, v1Public } from "@/server/api/v1";
import { searchProducts } from "@/server/market/catalogue";

/** GET /market/products?q=&category=&district=&sellerKind=&delivery=&sort=&page= — public. */
export const GET = v1Public(async ({ query }) => {
  const r = await searchProducts(queryObject(query));
  return { data: r.items, meta: { page: r.page, pages: r.pages, total: r.total } };
});
