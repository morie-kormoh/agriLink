import "server-only";
import { type Db, Prisma, prisma, type Tx } from "@agrilink/db";
import { stockAdjustSchema, stockFromBatchSchema } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { sendStockAlerts } from "./alerts";
import { requireShop } from "./sellers";

/**
 * Stock (module 14 §7.3–7.4). Every change is a MarketStockMove. Co-op produce can only come from
 * approved, paid purchase batches, and never more than was bought: the same rice can't be sold twice.
 */

const KG_PER_UNIT: Record<string, number> = { kg: 1, tonne: 1000 };

/** Kilograms bought and paid for in a batch for one crop (and grade), minus what shops already took. */
export async function availableKgFromBatch(
  db: Db,
  batchId: string,
  cropId: string,
  grade: string | null,
) {
  const purchases = await db.purchase.findMany({
    where: { batchId, cropId, status: "PAID", ...(grade ? { grade } : {}) },
    select: { quantity: true, unit: true, farmerId: true },
  });
  let bought = new Prisma.Decimal(0);
  for (const p of purchases) {
    const k = KG_PER_UNIT[p.unit.toLowerCase()];
    if (k) bought = bought.plus(p.quantity.times(k));
  }
  const used = await db.marketStockMove.aggregate({
    where: { batchId, type: "FROM_BATCH", product: { cropId } },
    _sum: { kg: true },
  });
  const left = bought.minus(used._sum.kg ?? 0);
  return {
    boughtKg: bought,
    usedKg: used._sum.kg ?? new Prisma.Decimal(0),
    availableKg: left.isNegative() ? new Prisma.Decimal(0) : left,
    farmerIds: [...new Set(purchases.map((p) => p.farmerId))],
  };
}

/** Approved batches of the co-op that still have produce for this listing. */
export async function batchesForProduct(actor: Actor, productId: string) {
  if (!can(actor, "market.stock.add")) throw forbidden();
  const shop = await requireShop(actor);
  const product = await prisma.marketProduct.findUnique({ where: { id: productId } });
  if (!product || product.sellerId !== shop.id) throw notFound("Product");
  if (shop.kind !== "COOPERATIVE" || !product.cropId) return [];
  const batches = await prisma.purchaseBatch.findMany({
    where: {
      ownerOrgId: shop.orgId,
      status: "APPROVED",
      purchases: { some: { cropId: product.cropId, status: "PAID" } },
    },
    orderBy: { approvedAt: "desc" },
    take: 30,
    select: { id: true, ref: true, approvedAt: true },
  });
  const out = [];
  for (const b of batches) {
    const a = await availableKgFromBatch(prisma, b.id, product.cropId, product.grade);
    if (a.availableKg.gt(0)) out.push({ ...b, ...a });
  }
  return out;
}

async function refreshSourceSummary(tx: Tx, productId: string) {
  const moves = await tx.marketStockMove.findMany({
    where: { productId, type: "FROM_BATCH", batchId: { not: null } },
    select: { batchId: true },
  });
  const batchIds = [...new Set(moves.map((m) => m.batchId!))];
  if (!batchIds.length) return;
  const product = await tx.marketProduct.findUniqueOrThrow({ where: { id: productId } });
  const purchases = await tx.purchase.findMany({
    where: { batchId: { in: batchIds }, cropId: product.cropId ?? undefined, status: "PAID" },
    select: {
      farmerId: true,
      farmer: { select: { district: { select: { name: true } } } },
      batch: { select: { ref: true } },
    },
  });
  const summary = {
    farmers: new Set(purchases.map((p) => p.farmerId)).size,
    districts: [...new Set(purchases.map((p) => p.farmer.district.name))].sort(),
    batches: [...new Set(purchases.map((p) => p.batch.ref))].sort(),
  };
  await tx.marketProduct.update({ where: { id: productId }, data: { sourceSummary: summary } });
}

export async function addStockFromBatch(
  actor: Actor,
  input: { productId: string; batchId: string; qty: number | string },
) {
  if (!can(actor, "market.stock.add")) throw forbidden();
  const data = stockFromBatchSchema.parse(input);
  const shop = await requireShop(actor);
  if (shop.kind !== "COOPERATIVE")
    throw new AppError("VALIDATION", "Only co-ops add stock from purchase batches.");
  const move = await prisma.$transaction(async (tx) => {
    // One batch at a time, so two officers can't both take the last bags.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`market-batch:${data.batchId}`}))`;
    const product = await tx.marketProduct.findUnique({ where: { id: data.productId } });
    if (!product || product.sellerId !== shop.id) throw notFound("Product");
    if (!product.cropId || !product.unitSizeKg)
      throw new AppError("VALIDATION", "Set the crop and unit size on this listing first.");
    const batch = await tx.purchaseBatch.findUnique({ where: { id: data.batchId } });
    if (!batch || batch.ownerOrgId !== shop.orgId || batch.status !== "APPROVED")
      throw new AppError("VALIDATION", "Choose one of your approved batches.");
    const kg = product.unitSizeKg.times(data.qty);
    const a = await availableKgFromBatch(tx, batch.id, product.cropId, product.grade);
    if (kg.gt(a.availableKg)) {
      const units = a.availableKg.dividedBy(product.unitSizeKg).toDecimalPlaces(2, 1);
      throw new AppError(
        "VALIDATION",
        `Batch ${batch.ref} has only ${a.availableKg.toFixed(0)} kg left for this listing (${units.toString()} ${product.unit}).`,
        "market.errors.batchLimit",
      );
    }
    const qty = new Prisma.Decimal(data.qty);
    await tx.marketProduct.update({
      where: { id: product.id },
      data: { stockQty: { increment: qty } },
    });
    const move = await tx.marketStockMove.create({
      data: {
        productId: product.id,
        type: "FROM_BATCH",
        qty,
        kg,
        batchId: batch.id,
        note: batch.ref,
        byId: actor.userId,
      },
    });
    await refreshSourceSummary(tx, product.id);
    await audit(tx, {
      actor,
      action: "market.stock_from_batch",
      entity: "MarketProduct",
      entityId: product.id,
      after: { batch: batch.ref, qty: qty.toString(), kg: kg.toString() },
    });
    return move;
  });
  await sendStockAlerts([data.productId]);
  return move;
}

/** Dealer restock, or an adjustment (damaged, counted wrong). Co-ops may only reduce. */
export async function adjustStock(
  actor: Actor,
  input: {
    productId: string;
    type: "RESTOCK" | "ADJUST";
    qty: number | string;
    note?: string | null;
  },
) {
  if (!can(actor, "market.stock.add")) throw forbidden();
  const data = stockAdjustSchema.parse(input);
  const shop = await requireShop(actor);
  const qty = new Prisma.Decimal(data.type === "RESTOCK" ? Math.abs(data.qty) : data.qty);
  if (shop.kind === "COOPERATIVE" && qty.isPositive())
    throw new AppError(
      "VALIDATION",
      "Co-op stock comes from purchase batches. Use “Add from batch”.",
      "market.errors.coopFromBatch",
    );
  if (data.type === "ADJUST" && !data.note)
    throw new AppError("VALIDATION", "Say why the stock changed.");
  const move = await prisma.$transaction(async (tx) => {
    const product = await tx.marketProduct.findUnique({ where: { id: data.productId } });
    if (!product || product.sellerId !== shop.id) throw notFound("Product");
    if (qty.isNegative()) {
      const n = await tx.$executeRaw`
        UPDATE "MarketProduct" SET "stockQty" = "stockQty" + ${qty}, "updatedAt" = now()
        WHERE "id" = ${product.id} AND "stockQty" + ${qty} >= 0`;
      if (n !== 1)
        throw new AppError(
          "VALIDATION",
          `Only ${product.stockQty.toString()} ${product.unit} in stock (held items can't be removed).`,
        );
    } else {
      await tx.marketProduct.update({
        where: { id: product.id },
        data: { stockQty: { increment: qty } },
      });
    }
    const move = await tx.marketStockMove.create({
      data: {
        productId: product.id,
        type: data.type,
        qty,
        note: data.note || null,
        byId: actor.userId,
      },
    });
    await audit(tx, {
      actor,
      action: "market.stock_adjusted",
      entity: "MarketProduct",
      entityId: product.id,
      after: { type: data.type, qty: qty.toString(), note: data.note },
    });
    return move;
  });
  await sendStockAlerts([data.productId]);
  return move;
}
