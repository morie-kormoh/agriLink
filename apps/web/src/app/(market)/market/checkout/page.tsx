import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { prisma } from "@agrilink/db";
import { formatSlPhone } from "@agrilink/validation";
import { type CheckoutSeller, CheckoutForm } from "@/components/market/checkout-form";
import { CheckoutSteps } from "@/components/market/steps";
import { getMarketUser } from "@/server/market/actor";
import { getAddress } from "@/server/market/address";
import { getCart } from "@/server/market/cart";
import { sellerPayOptions } from "@/server/market/checkout";

export async function generateMetadata() {
  const t = await getTranslations("market");
  return { title: t("checkout") };
}

export default async function CheckoutPage() {
  const user = await getMarketUser();
  if (!user) redirect("/market/login?next=%2Fmarket%2Fcheckout");
  const t = await getTranslations("market");
  const cart = await getCart({ userId: user.userId });
  if (!cart.count || !cart.ready) redirect("/market/cart");
  const saved = await getAddress(user.userId);
  const address = saved ? { districtId: saved.districtId, address: saved.address } : null;
  const districtIds = [...new Set(cart.groups.flatMap((g) => g.seller.deliversTo))];
  const districts = await prisma.district.findMany({
    where: { id: { in: districtIds } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const byId = new Map(districts.map((d) => [d.id, d]));
  const sellers: CheckoutSeller[] = [];
  for (const g of cart.groups) {
    const pay = await sellerPayOptions(g.seller.orgId, g.seller.acceptsCash);
    sellers.push({
      id: g.seller.id,
      displayName: g.seller.displayName,
      district: g.seller.district.name,
      pickupAddress: g.seller.pickupAddress,
      subtotalLe: g.subtotalLe.toFixed(2),
      deliveryFeeLe: g.seller.deliveryFeeLe?.toFixed(2) ?? null,
      deliversTo: g.seller.deliversTo
        .map((id) => byId.get(id))
        .filter((d): d is { id: string; name: string } => !!d),
      ...pay,
      lines: g.lines.map((l) => ({
        productId: l.productId,
        photoCount: l.photoCount,
        icon: l.icon,
        title: l.title,
        qty: l.qty.toString(),
        unit: l.unit,
        totalLe: l.totalLe.toFixed(2),
      })),
    });
  }
  return (
    <>
      <CheckoutSteps at={1} />
      <h1 className="font-display text-ink mb-6 text-3xl font-bold">{t("checkout")}</h1>
      <CheckoutForm
        sellers={sellers}
        defaultName={user.name ?? ""}
        defaultPhone={formatSlPhone(user.phone)}
        canBuyForOrg={user.canBuyForOrg}
        orgName={user.orgName}
        savedAddress={address}
      />
    </>
  );
}
