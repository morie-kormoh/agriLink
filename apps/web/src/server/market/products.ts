import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import { productSchema, type ProductInput } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { sendStockAlerts } from "./alerts";
import { parseImage } from "./images";
import { requireShop, uniqueSlug } from "./sellers";

/** Listings (module 14 §7.2). */

export const MAX_PHOTOS = 4;

async function checkCategory(
  actor: Actor,
  shopKind: "COOPERATIVE" | "AGRO_DEALER",
  categoryId: string,
) {
  const category = await prisma.marketCategory.findUnique({ where: { id: categoryId } });
  if (!category) throw new AppError("VALIDATION", "Choose a category.");
  if (shopKind === "COOPERATIVE" && category.kind !== "PRODUCE")
    throw new AppError(
      "VALIDATION",
      "Co-ops can sell produce only.",
      "market.errors.coopProduceOnly",
    );
  if (category.restricted && shopKind !== "AGRO_DEALER")
    throw new AppError(
      "VALIDATION",
      "Only verified agro-dealers can sell crop-protection products.",
      "market.errors.restricted",
    );
  return category;
}

function unitSize(unit: string, given?: number | null): Prisma.Decimal | null {
  if (given && given > 0) return new Prisma.Decimal(given);
  const u = unit.toLowerCase().trim();
  if (u === "kg") return new Prisma.Decimal(1);
  if (u === "tonne") return new Prisma.Decimal(1000);
  const m = /(\d+(?:\.\d+)?)\s*kg/.exec(u);
  return m ? new Prisma.Decimal(m[1]!) : null;
}

async function ownProduct(actor: Actor, id: string) {
  const shop = await requireShop(actor);
  const p = await prisma.marketProduct.findUnique({ where: { id } });
  if (!p || p.sellerId !== shop.id) throw notFound("Product");
  return { shop, product: p };
}

export async function createProduct(
  actor: Actor,
  input: ProductInput & { unitSizeKg?: number | null },
) {
  if (!can(actor, "market.product.edit")) throw forbidden();
  const shop = await requireShop(actor);
  const data = productSchema.parse(input);
  const category = await checkCategory(actor, shop.kind, data.categoryId);
  if (data.dealerItemId) {
    const item = await prisma.dealerItem.findUnique({
      where: { id: data.dealerItemId },
      include: { dealer: true },
    });
    if (!item || item.dealer.orgId !== shop.orgId)
      throw new AppError("VALIDATION", "That catalogue item isn't yours.");
  }
  const size = unitSize(data.unit, input.unitSizeKg);
  if (shop.kind === "COOPERATIVE" && !size)
    throw new AppError(
      "VALIDATION",
      "Say how many kg are in one unit (for example a 50 kg bag).",
      "market.errors.unitSize",
    );
  const slug = await uniqueSlug(
    data.title,
    async (s) => !!(await prisma.marketProduct.findUnique({ where: { slug: s } })),
  );
  return prisma.$transaction(async (tx) => {
    const p = await tx.marketProduct.create({
      data: {
        sellerId: shop.id,
        categoryId: category.id,
        kind: category.kind,
        slug,
        title: data.title,
        description: data.description || null,
        unit: data.unit,
        unitSizeKg: size,
        priceLe: new Prisma.Decimal(data.priceLe),
        minOrderQty: new Prisma.Decimal(data.minOrderQty),
        stepQty: new Prisma.Decimal(data.stepQty),
        cropId: data.cropId || null,
        grade: data.grade || null,
        dealerItemId: data.dealerItemId || null,
        createdById: actor.userId,
      },
    });
    await audit(tx, {
      actor,
      action: "market.product_created",
      entity: "MarketProduct",
      entityId: p.id,
      after: p,
    });
    return p;
  });
}

export async function updateProduct(
  actor: Actor,
  id: string,
  input: ProductInput & { unitSizeKg?: number | null },
) {
  if (!can(actor, "market.product.edit")) throw forbidden();
  const { shop, product } = await ownProduct(actor, id);
  const data = productSchema.parse(input);
  const category = await checkCategory(actor, shop.kind, data.categoryId);
  // A co-op can't change what a listing *is* once stock came from batches (keeps the batch limit honest).
  const fromBatches = await prisma.marketStockMove.count({
    where: { productId: id, type: "FROM_BATCH" },
  });
  if (fromBatches && (data.cropId || null) !== product.cropId)
    throw new AppError("VALIDATION", "The crop can't change after stock was added from batches.");
  const size = unitSize(data.unit, input.unitSizeKg);
  if (fromBatches && size && product.unitSizeKg && !size.equals(product.unitSizeKg))
    throw new AppError(
      "VALIDATION",
      "The unit size can't change after stock was added from batches.",
    );
  return prisma.$transaction(async (tx) => {
    const p = await tx.marketProduct.update({
      where: { id },
      data: {
        categoryId: category.id,
        kind: category.kind,
        title: data.title,
        description: data.description || null,
        unit: data.unit,
        unitSizeKg: size,
        priceLe: new Prisma.Decimal(data.priceLe),
        minOrderQty: new Prisma.Decimal(data.minOrderQty),
        stepQty: new Prisma.Decimal(data.stepQty),
        cropId: data.cropId || null,
        grade: data.grade || null,
      },
    });
    await audit(tx, {
      actor,
      action: "market.product_updated",
      entity: "MarketProduct",
      entityId: id,
      before: product,
      after: p,
    });
    return p;
  });
}

export async function setProductStatus(
  actor: Actor,
  id: string,
  status: "ACTIVE" | "PAUSED" | "ARCHIVED",
) {
  if (!can(actor, "market.product.edit")) throw forbidden();
  const { product } = await ownProduct(actor, id);
  if (status === "ACTIVE" && product.hiddenReason)
    throw new AppError(
      "CONFLICT",
      `SaloneFarm hid this listing: ${product.hiddenReason}. Contact SaloneFarm to show it again.`,
    );
  const updated = await prisma.$transaction(async (tx) => {
    const p = await tx.marketProduct.update({ where: { id }, data: { status } });
    await audit(tx, {
      actor,
      action: `market.product_${status.toLowerCase()}`,
      entity: "MarketProduct",
      entityId: id,
      before: { status: product.status },
      after: { status },
    });
    return p;
  });
  if (status === "ACTIVE") await sendStockAlerts([id]);
  return updated;
}

/** Admin: hide or show a listing (moderation). */
export async function setProductHidden(actor: Actor, id: string, reason: string | null) {
  if (!can(actor, "market.admin")) throw forbidden();
  const p = await prisma.marketProduct.findUnique({ where: { id } });
  if (!p) throw notFound("Product");
  return prisma.$transaction(async (tx) => {
    const updated = await tx.marketProduct.update({
      where: { id },
      data: reason
        ? { hiddenReason: reason, status: p.status === "ACTIVE" ? "PAUSED" : p.status }
        : { hiddenReason: null },
    });
    await audit(tx, {
      actor,
      action: reason ? "market.product_hidden" : "market.product_unhidden",
      entity: "MarketProduct",
      entityId: id,
      after: { reason },
    });
    return updated;
  });
}

/** Admin: every listing, for moderation. */
export async function adminListProducts(
  actor: Actor,
  filters: { q?: string; state?: string; page?: number } = {},
) {
  if (!can(actor, "market.admin")) throw forbidden();
  const take = 50;
  const page = Math.max(1, filters.page ?? 1);
  const q = filters.q?.trim();
  const where: Prisma.MarketProductWhereInput = {
    ...(filters.state === "hidden"
      ? { hiddenReason: { not: null } }
      : filters.state === "active"
        ? { status: "ACTIVE", hiddenReason: null }
        : { status: { not: "ARCHIVED" } }),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { seller: { displayName: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  const [products, total] = await Promise.all([
    prisma.marketProduct.findMany({
      where,
      include: { category: true, seller: { select: { id: true, displayName: true } } },
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * take,
      take,
    }),
    prisma.marketProduct.count({ where }),
  ]);
  return { products, total, page, pages: Math.max(1, Math.ceil(total / take)) };
}

/** Add a photo sent as a data URL (the browser compresses it first). */
export async function addProductPhoto(actor: Actor, id: string, dataUrl: string) {
  if (!can(actor, "market.product.edit")) throw forbidden();
  const { product } = await ownProduct(actor, id);
  const image = parseImage(dataUrl);
  if (product.photoCount >= MAX_PHOTOS)
    throw new AppError("VALIDATION", `Up to ${MAX_PHOTOS} photos per product.`);
  await prisma.$transaction(async (tx) => {
    await tx.marketPhoto.create({
      data: { productId: id, sort: product.photoCount, ...image },
    });
    await tx.marketProduct.update({ where: { id }, data: { photoCount: { increment: 1 } } });
  });
}

export async function removeProductPhoto(actor: Actor, id: string, sort: number) {
  if (!can(actor, "market.product.edit")) throw forbidden();
  await ownProduct(actor, id);
  await prisma.$transaction(async (tx) => {
    const del = await tx.marketPhoto.deleteMany({ where: { productId: id, sort } });
    if (!del.count) return;
    const rest = await tx.marketPhoto.findMany({
      where: { productId: id },
      orderBy: { sort: "asc" },
      select: { id: true },
    });
    // Renumber (two passes avoid the unique (productId, sort) clash).
    for (const [i, ph] of rest.entries())
      await tx.marketPhoto.update({ where: { id: ph.id }, data: { sort: 100 + i } });
    for (const [i, ph] of rest.entries())
      await tx.marketPhoto.update({ where: { id: ph.id }, data: { sort: i } });
    await tx.marketProduct.update({ where: { id }, data: { photoCount: rest.length } });
  });
}

/** Swap a photo with the first one, which is what customers see in lists. */
export async function setMainPhoto(actor: Actor, id: string, sort: number) {
  if (!can(actor, "market.product.edit")) throw forbidden();
  const { product } = await ownProduct(actor, id);
  if (!Number.isInteger(sort) || sort < 1 || sort >= product.photoCount) return;
  await prisma.$transaction(async (tx) => {
    const move = (from: number, to: number) =>
      tx.marketPhoto.update({
        where: { productId_sort: { productId: id, sort: from } },
        data: { sort: to },
      });
    await move(0, 100);
    await move(sort, 0);
    await move(100, sort);
    await tx.marketProduct.update({ where: { id }, data: { photoCount: product.photoCount } });
  });
}

export async function getPhoto(productId: string, sort: number) {
  return prisma.marketPhoto.findUnique({
    where: { productId_sort: { productId, sort } },
    select: { mime: true, data: true, createdAt: true },
  });
}

export async function listShopProducts(actor: Actor) {
  const shop = await requireShop(actor);
  return prisma.marketProduct.findMany({
    where: { sellerId: shop.id, status: { not: "ARCHIVED" } },
    include: { category: true, crop: { select: { name: true } } },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getShopProduct(actor: Actor, id: string) {
  const { product } = await ownProduct(actor, id);
  const [moves, category] = await Promise.all([
    prisma.marketStockMove.findMany({
      where: { productId: id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.marketCategory.findUnique({ where: { id: product.categoryId } }),
  ]);
  return { product, moves, category };
}

export async function listCategories() {
  return prisma.marketCategory.findMany({ orderBy: { sort: "asc" } });
}
