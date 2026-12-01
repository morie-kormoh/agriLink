import { v1Public } from "@/server/api/v1";
import { getShop } from "@/server/market/catalogue";

/** GET /market/shops/{slug} — public. */
export const GET = v1Public<{ slug: string }>(async ({ params }) => {
  const { shop, products } = await getShop(params.slug);
  return {
    data: {
      slug: shop.slug,
      displayName: shop.displayName,
      kind: shop.kind,
      about: shop.about,
      district: shop.district.name,
      pickupAddress: shop.pickupAddress,
      pickupHours: shop.pickupHours,
      phone: shop.phone,
      products,
    },
  };
});
