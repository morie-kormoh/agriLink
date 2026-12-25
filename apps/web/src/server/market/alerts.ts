import "server-only";
import { prisma } from "@agrilink/db";
import { formatLe } from "@agrilink/validation";
import { env } from "../env";
import { AppError, notFound } from "../errors";
import { notify } from "../notify/service";

/** "Tell me when it's back" (module 14 §9.4): one message per request, when stock returns. */
export async function requestStockAlert(userId: string, productId: string) {
  const p = await prisma.marketProduct.findFirst({
    where: { id: productId, status: "ACTIVE", hiddenReason: null, seller: { status: "ACTIVE" } },
  });
  if (!p) throw notFound("Product");
  if (p.stockQty.gte(p.minOrderQty))
    throw new AppError("CONFLICT", "This product is in stock now. Refresh the page.");
  await prisma.marketStockAlert.upsert({
    where: { productId_userId: { productId, userId } },
    create: { productId, userId },
    update: {},
  });
}

export async function hasStockAlert(userId: string, productId: string) {
  return !!(await prisma.marketStockAlert.findUnique({
    where: { productId_userId: { productId, userId } },
  }));
}

/** Call after stock was added or released. Cheap when nobody is waiting; never throws. */
export async function sendStockAlerts(productIds: string[]) {
  try {
    const waiting = await prisma.marketStockAlert.findMany({
      where: { productId: { in: productIds } },
      include: { product: { include: { seller: true } } },
      take: 500,
    });
    for (const a of waiting) {
      const p = a.product;
      const forSale =
        p.status === "ACTIVE" &&
        !p.hiddenReason &&
        p.seller.status === "ACTIVE" &&
        p.stockQty.gte(p.minOrderQty);
      if (!forSale) continue;
      const taken = await prisma.marketStockAlert.deleteMany({
        where: { productId: a.productId, userId: a.userId },
      });
      if (taken.count !== 1) continue;
      await notify({
        userId: a.userId,
        template: "market.backInStock",
        vars: {
          title: p.title,
          shop: p.seller.displayName,
          price: formatLe(p.priceLe),
          unit: p.unit,
          url: `${env().APP_URL.replace(/\/$/, "")}/market/p/${p.slug}`,
        },
        href: `/market/p/${p.slug}`,
      });
    }
  } catch (e) {
    console.error("[market] stock alerts failed:", (e as Error).message);
  }
}
