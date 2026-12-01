import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import { cartItemSchema } from "@agrilink/validation";
import { AppError, notFound } from "../errors";
import type { CartOwner } from "./actor";
import { visibleProduct } from "./catalogue";

/** Carts (module 14 §7.5): a guest cart (cookie) is merged into the person's cart at sign-in. */

function ownerWhere(owner: CartOwner) {
  return "userId" in owner ? { userId: owner.userId } : { guestToken: owner.guestToken };
}

async function ensureCart(owner: CartOwner) {
  const where = ownerWhere(owner);
  const found = await prisma.marketCart.findFirst({ where });
  if (found) return found;
  try {
    return await prisma.marketCart.create({ data: where });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return prisma.marketCart.findFirstOrThrow({ where });
    throw e;
  }
}

/** Quantity must be ≥ minimum and a whole number of steps (e.g. whole 50 kg bags). */
export function checkQty(
  qty: Prisma.Decimal,
  p: { minOrderQty: Prisma.Decimal; stepQty: Prisma.Decimal; unit: string },
) {
  if (qty.lt(p.minOrderQty))
    throw new AppError(
      "VALIDATION",
      `The minimum order is ${p.minOrderQty.toString()} ${p.unit}.`,
      "market.errors.minQty",
    );
  if (!qty.mod(p.stepQty).isZero())
    throw new AppError(
      "VALIDATION",
      `Order in steps of ${p.stepQty.toString()} ${p.unit}.`,
      "market.errors.stepQty",
    );
}

export async function addToCart(
  owner: CartOwner,
  input: { productId: string; qty: number | string },
) {
  const data = cartItemSchema.parse(input);
  const product = await prisma.marketProduct.findFirst({
    where: { id: data.productId, ...visibleProduct },
  });
  if (!product) throw notFound("Product");
  const cart = await ensureCart(owner);
  const existing = await prisma.marketCartItem.findUnique({
    where: { cartId_productId: { cartId: cart.id, productId: product.id } },
  });
  const qty = new Prisma.Decimal(data.qty).plus(existing?.qty ?? 0);
  checkQty(qty, product);
  if (qty.gt(product.stockQty))
    throw new AppError(
      "CONFLICT",
      `Only ${product.stockQty.toString()} ${product.unit} available.`,
      "market.errors.notEnoughStock",
    );
  await prisma.marketCartItem.upsert({
    where: { cartId_productId: { cartId: cart.id, productId: product.id } },
    create: { cartId: cart.id, productId: product.id, qty, priceLe: product.priceLe },
    update: { qty },
  });
  return cartCount(owner);
}

export async function setCartQty(
  owner: CartOwner,
  input: { productId: string; qty: number | string },
) {
  const data = cartItemSchema.parse(input);
  const cart = await prisma.marketCart.findFirst({ where: ownerWhere(owner) });
  if (!cart) throw notFound("Cart");
  const product = await prisma.marketProduct.findUnique({ where: { id: data.productId } });
  if (!product) throw notFound("Product");
  const qty = new Prisma.Decimal(data.qty);
  checkQty(qty, product);
  if (qty.gt(product.stockQty))
    throw new AppError(
      "CONFLICT",
      `Only ${product.stockQty.toString()} ${product.unit} available.`,
      "market.errors.notEnoughStock",
    );
  await prisma.marketCartItem.updateMany({
    where: { cartId: cart.id, productId: product.id },
    data: { qty },
  });
}

export async function removeFromCart(owner: CartOwner, productId: string) {
  const cart = await prisma.marketCart.findFirst({ where: ownerWhere(owner) });
  if (!cart) return;
  await prisma.marketCartItem.deleteMany({ where: { cartId: cart.id, productId } });
}

/** Accept the current price of an item whose price changed since it was added. */
export async function acceptCartPrice(owner: CartOwner, productId: string) {
  const cart = await prisma.marketCart.findFirst({ where: ownerWhere(owner) });
  if (!cart) return;
  const p = await prisma.marketProduct.findUnique({ where: { id: productId } });
  if (!p) return;
  await prisma.marketCartItem.updateMany({
    where: { cartId: cart.id, productId },
    data: { priceLe: p.priceLe },
  });
}

export async function cartCount(owner: CartOwner | null): Promise<number> {
  if (!owner) return 0;
  return prisma.marketCartItem.count({ where: { cart: ownerWhere(owner) } });
}

export type CartLineProblem = "UNAVAILABLE" | "NOT_ENOUGH_STOCK" | "PRICE_CHANGED" | "QTY_RULE";

/** The cart grouped by seller, with problems the customer must fix before checkout. */
export async function getCart(owner: CartOwner | null) {
  if (!owner) return { groups: [], totalLe: new Prisma.Decimal(0), count: 0, ready: false };
  const cart = await prisma.marketCart.findFirst({
    where: ownerWhere(owner),
    include: {
      items: {
        orderBy: { addedAt: "asc" },
        include: {
          product: {
            include: {
              seller: {
                include: { district: { select: { id: true, name: true } }, org: true },
              },
              category: { select: { icon: true, nameKey: true } },
            },
          },
        },
      },
    },
  });
  const groups = new Map<
    string,
    {
      seller: NonNullable<typeof cart>["items"][number]["product"]["seller"];
      lines: {
        productId: string;
        slug: string;
        title: string;
        unit: string;
        photoCount: number;
        icon: string;
        qty: Prisma.Decimal;
        priceLe: Prisma.Decimal;
        cartPriceLe: Prisma.Decimal;
        totalLe: Prisma.Decimal;
        stockQty: Prisma.Decimal;
        minOrderQty: Prisma.Decimal;
        stepQty: Prisma.Decimal;
        problem: CartLineProblem | null;
      }[];
      subtotalLe: Prisma.Decimal;
    }
  >();
  let total = new Prisma.Decimal(0);
  let ready = true;
  for (const it of cart?.items ?? []) {
    const p = it.product;
    const visible = p.status === "ACTIVE" && !p.hiddenReason && p.seller.status === "ACTIVE";
    let problem: CartLineProblem | null = null;
    if (!visible) problem = "UNAVAILABLE";
    else if (it.qty.gt(p.stockQty)) problem = "NOT_ENOUGH_STOCK";
    else if (it.qty.lt(p.minOrderQty) || !it.qty.mod(p.stepQty).isZero()) problem = "QTY_RULE";
    else if (!it.priceLe.equals(p.priceLe)) problem = "PRICE_CHANGED";
    if (problem) ready = false;
    const lineTotal = p.priceLe.times(it.qty).toDecimalPlaces(2);
    const g = groups.get(p.sellerId) ?? {
      seller: p.seller,
      lines: [],
      subtotalLe: new Prisma.Decimal(0),
    };
    g.lines.push({
      productId: p.id,
      slug: p.slug,
      title: p.title,
      unit: p.unit,
      photoCount: p.photoCount,
      icon: p.category.icon,
      qty: it.qty,
      priceLe: p.priceLe,
      cartPriceLe: it.priceLe,
      totalLe: lineTotal,
      stockQty: p.stockQty,
      minOrderQty: p.minOrderQty,
      stepQty: p.stepQty,
      problem,
    });
    if (problem !== "UNAVAILABLE") {
      g.subtotalLe = g.subtotalLe.plus(lineTotal);
      total = total.plus(lineTotal);
    }
    groups.set(p.sellerId, g);
  }
  const list = [...groups.values()];
  return {
    groups: list,
    totalLe: total,
    count: cart?.items.length ?? 0,
    ready: ready && list.length > 0,
  };
}

/** At sign-in: move the visitor's guest cart into their own cart (quantities add up). */
export async function mergeGuestCart(guestToken: string, userId: string) {
  const guest = await prisma.marketCart.findUnique({
    where: { guestToken },
    include: { items: true },
  });
  if (!guest) return;
  if (guest.items.length) {
    const mine = await ensureCart({ userId });
    for (const it of guest.items) {
      const existing = await prisma.marketCartItem.findUnique({
        where: { cartId_productId: { cartId: mine.id, productId: it.productId } },
      });
      if (existing)
        await prisma.marketCartItem.update({
          where: { id: existing.id },
          data: { qty: existing.qty.plus(it.qty) },
        });
      else
        await prisma.marketCartItem.create({
          data: { cartId: mine.id, productId: it.productId, qty: it.qty, priceLe: it.priceLe },
        });
    }
  }
  await prisma.marketCart.delete({ where: { id: guest.id } });
}
