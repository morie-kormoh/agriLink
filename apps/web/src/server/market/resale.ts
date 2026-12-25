import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import { restockFromOrderSchema } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { requireShop, uniqueSlug } from "./sellers";

/**
 * "Add to my shop" (module 14 rule 4): an agro-dealer puts produce it bought from a co-op on sale in
 * its own shop. Each order line can be used once, and the listing keeps saying which farmers and
 * batches the produce came from.
 */
export async function resaleItems(actor: Actor, orderRef: string) {
  if (!can(actor, "market.stock.add") || actor.role !== "AGRO_DEALER" || !actor.orgId) return [];
  const order = await prisma.marketOrder.findFirst({
    where: {
      ref: orderRef,
      status: "COMPLETED",
      customerOrgId: actor.orgId,
      seller: { kind: "COOPERATIVE" },
    },
    include: { items: { where: { product: { kind: "PRODUCE" } } } },
  });
  return order?.items ?? [];
}

type Summary = { farmers: number; districts: string[]; batches: string[] };

export async function addOrderItemToShop(
  actor: Actor,
  input: { orderRef: string; itemId: string; priceLe: number | string },
) {
  if (!can(actor, "market.stock.add") || !can(actor, "market.product.edit")) throw forbidden();
  const data = restockFromOrderSchema.parse(input);
  const shop = await requireShop(actor);
  if (shop.kind !== "AGRO_DEALER") throw forbidden();
  const item = (await resaleItems(actor, data.orderRef)).find((i) => i.id === data.itemId);
  if (!item) throw notFound("Order item");
  const source = await prisma.marketProduct.findUniqueOrThrow({ where: { id: item.productId } });
  const slug = await uniqueSlug(
    item.title,
    async (s) => !!(await prisma.marketProduct.findUnique({ where: { slug: s } })),
  );
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.marketOrderItem.updateMany({
      where: { id: item.id, restockedAt: null },
      data: { restockedAt: new Date() },
    });
    if (claimed.count !== 1)
      throw new AppError("CONFLICT", "These goods are already in your shop.");
    const existing = await tx.marketProduct.findFirst({
      where: {
        sellerId: shop.id,
        kind: "PRODUCE",
        title: item.title,
        unit: item.unit,
        cropId: source.cropId,
        grade: source.grade,
        status: { not: "ARCHIVED" },
      },
    });
    const priceLe = new Prisma.Decimal(data.priceLe);
    let product;
    if (existing) {
      const [a, b] = [existing.sourceSummary, source.sourceSummary] as (Summary | null)[];
      const batches = [...new Set([...(a?.batches ?? []), ...(b?.batches ?? [])])].sort();
      const farmers = await tx.purchase.findMany({
        where: {
          batch: { ref: { in: batches } },
          cropId: source.cropId ?? undefined,
          status: "PAID",
        },
        select: { farmerId: true },
        distinct: ["farmerId"],
      });
      product = await tx.marketProduct.update({
        where: { id: existing.id },
        data: {
          priceLe,
          stockQty: { increment: item.qty },
          ...(batches.length
            ? {
                sourceSummary: {
                  farmers: farmers.length,
                  districts: [
                    ...new Set([...(a?.districts ?? []), ...(b?.districts ?? [])]),
                  ].sort(),
                  batches,
                },
              }
            : {}),
        },
      });
    } else {
      product = await tx.marketProduct.create({
        data: {
          sellerId: shop.id,
          categoryId: source.categoryId,
          kind: "PRODUCE",
          slug,
          title: item.title,
          description: source.description,
          unit: item.unit,
          unitSizeKg: source.unitSizeKg,
          priceLe,
          stockQty: item.qty,
          cropId: source.cropId,
          grade: source.grade,
          sourceSummary: source.sourceSummary ?? undefined,
          createdById: actor.userId,
        },
      });
    }
    await tx.marketStockMove.create({
      data: {
        productId: product.id,
        type: "RESTOCK",
        qty: item.qty,
        orderId: item.orderId,
        note: `Bought in ${data.orderRef}`,
        byId: actor.userId,
      },
    });
    await audit(tx, {
      actor,
      action: "market.stock_from_order",
      entity: "MarketProduct",
      entityId: product.id,
      after: { order: data.orderRef, qty: item.qty.toString(), priceLe: priceLe.toFixed(2) },
    });
    return product;
  });
}
