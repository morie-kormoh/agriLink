import { v1Public } from "@/server/api/v1";
import { getProduct } from "@/server/market/catalogue";

/** GET /market/products/{slug} — public. */
export const GET = v1Public<{ slug: string }>(async ({ params }) => {
  const { product, more, deliveryDistricts } = await getProduct(params.slug);
  const { seller, ...p } = product;
  return {
    data: {
      ...p,
      seller: {
        slug: seller.slug,
        displayName: seller.displayName,
        kind: seller.kind,
        district: seller.district.name,
        pickupAddress: seller.pickupAddress,
        pickupHours: seller.pickupHours,
        deliveryDistricts,
        deliveryFeeLe: seller.deliveryFeeLe,
        acceptsCash: seller.acceptsCash,
      },
      more,
    },
  };
});
