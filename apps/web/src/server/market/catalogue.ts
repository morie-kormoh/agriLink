import "server-only";
import type { Prisma } from "@agrilink/db";
import { prisma } from "@agrilink/db";
import { productSearchSchema, type ProductSearch } from "@agrilink/validation";
import { notFound } from "../errors";

/** Public catalogue (module 14 §10): only active products of active shops, never hidden ones. */

export const PAGE_SIZE = 24;

export const visibleProduct: Prisma.MarketProductWhereInput = {
  status: "ACTIVE",
  hiddenReason: null,
  seller: { status: "ACTIVE" },
};

/** Krio and common spellings → the English word used in listings. */
const SYNONYMS: Record<string, string> = {
  rays: "rice",
  res: "rice",
  kasada: "cassava",
  kasava: "cassava",
  granat: "groundnut",
  "ground nut": "groundnut",
  peanut: "groundnut",
  pamɔyl: "palm oil",
  pamoil: "palm oil",
  "palm-oil": "palm oil",
  kɔko: "cocoa",
  koko: "cocoa",
  kɔfi: "coffee",
  fɛtilayza: "fertiliser",
  fetilayza: "fertiliser",
  fertilizer: "fertiliser",
  sid: "seed",
  pepa: "pepper",
  kɔtlas: "cutlass",
  kotlas: "cutlass",
};

export function normaliseQuery(q: string): string {
  const lower = q.trim().toLowerCase();
  return SYNONYMS[lower] ?? lower;
}

export const cardSelect = {
  id: true,
  slug: true,
  title: true,
  unit: true,
  priceLe: true,
  minOrderQty: true,
  stepQty: true,
  stockQty: true,
  photoCount: true,
  kind: true,
  sourceSummary: true,
  createdAt: true,
  category: { select: { slug: true, nameKey: true, icon: true } },
  seller: {
    select: {
      slug: true,
      displayName: true,
      kind: true,
      deliversTo: true,
      district: { select: { id: true, name: true, code: true } },
    },
  },
} satisfies Prisma.MarketProductSelect;

export type ProductCard = Prisma.MarketProductGetPayload<{ select: typeof cardSelect }>;

export async function listCategories() {
  const [cats, counts] = await Promise.all([
    prisma.marketCategory.findMany({ orderBy: { sort: "asc" } }),
    prisma.marketProduct.groupBy({
      by: ["categoryId"],
      where: visibleProduct,
      _count: { _all: true },
    }),
  ]);
  const byId = new Map(counts.map((c) => [c.categoryId, c._count._all]));
  return cats.map((c) => ({ ...c, count: byId.get(c.id) ?? 0 }));
}

export async function searchProducts(input: ProductSearch) {
  const f = productSearchSchema.parse(input);
  const and: Prisma.MarketProductWhereInput[] = [visibleProduct];
  if (f.q) {
    const words = normaliseQuery(f.q).split(/\s+/).filter(Boolean).slice(0, 5);
    for (const w of words) {
      const term = SYNONYMS[w] ?? w;
      and.push({
        OR: [
          { title: { contains: term, mode: "insensitive" } },
          { description: { contains: term, mode: "insensitive" } },
          { crop: { name: { contains: term, mode: "insensitive" } } },
          { category: { slug: { contains: term.replace(/\s+/g, "-") } } },
          { seller: { displayName: { contains: term, mode: "insensitive" } } },
        ],
      });
    }
  }
  if (f.category) and.push({ category: { slug: f.category } });
  if (f.sellerKind) and.push({ seller: { kind: f.sellerKind } });
  if (f.district) {
    const d = await prisma.district.findFirst({
      where: { OR: [{ id: f.district }, { code: f.district.toUpperCase() }] },
    });
    if (d)
      and.push(
        f.delivery
          ? { seller: { OR: [{ districtId: d.id }, { deliversTo: { has: d.id } }] } }
          : { seller: { districtId: d.id } },
      );
  } else if (f.delivery) {
    and.push({ seller: { NOT: { deliversTo: { isEmpty: true } } } });
  }
  if (f.inStock) and.push({ stockQty: { gt: 0 } });
  if (f.minPrice != null || f.maxPrice != null)
    and.push({ priceLe: { gte: f.minPrice, lte: f.maxPrice } });
  // The id last, so products with the same price or date never repeat across pages.
  const orderBy: Prisma.MarketProductOrderByWithRelationInput[] = [
    f.sort === "price_asc"
      ? { priceLe: "asc" }
      : f.sort === "price_desc"
        ? { priceLe: "desc" }
        : f.sort === "popular"
          ? { orderItems: { _count: "desc" } }
          : { createdAt: "desc" },
    { id: "asc" },
  ];
  const where = { AND: and };
  const [items, total] = await Promise.all([
    prisma.marketProduct.findMany({
      where,
      select: cardSelect,
      orderBy,
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.marketProduct.count({ where }),
  ]);
  return {
    items,
    total,
    page: f.page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    filters: f,
  };
}

/** Orders that went through: paid, or placed for cash. Unpaid and cancelled ones don't count. */
const REAL_ORDER: Prisma.MarketOrderWhereInput = {
  status: { in: ["PLACED", "PAID", "PREPARING", "READY", "COMPLETED"] },
};

/** What people really order most, from the orders themselves. */
async function popularProducts(take: number) {
  const top = await prisma.marketOrderItem.groupBy({
    by: ["productId"],
    where: { order: REAL_ORDER, product: { ...visibleProduct, stockQty: { gt: 0 } } },
    _count: { _all: true },
    orderBy: [{ _count: { productId: "desc" } }, { productId: "asc" }],
    take,
  });
  const items = await prisma.marketProduct.findMany({
    where: { id: { in: top.map((x) => x.productId) } },
    select: cardSelect,
  });
  const byId = new Map(items.map((p) => [p.id, p]));
  return top.flatMap((x) => byId.get(x.productId) ?? []);
}

/** For the site's home page: what sells most, then the newest, so the row is full from day one. */
export async function marketPreview(take = 10) {
  const [popular, newest, categories] = await Promise.all([
    popularProducts(take),
    prisma.marketProduct.findMany({
      where: { ...visibleProduct, stockQty: { gt: 0 } },
      select: cardSelect,
      orderBy: { createdAt: "desc" },
      take,
    }),
    listCategories(),
  ]);
  const seen = new Set(popular.map((p) => p.id));
  return {
    items: [...popular, ...newest.filter((p) => !seen.has(p.id))].slice(0, take),
    categories: categories.filter((c) => c.count > 0),
  };
}

/** Open shops with something for sale, the fullest first. */
async function listShops(take: number) {
  const shops = await prisma.marketSeller.findMany({
    where: { status: "ACTIVE", products: { some: visibleProduct } },
    select: {
      id: true,
      slug: true,
      displayName: true,
      kind: true,
      logoAt: true,
      deliversTo: true,
      district: { select: { name: true } },
      _count: { select: { products: { where: visibleProduct } } },
    },
    orderBy: [{ products: { _count: "desc" } }, { displayName: "asc" }],
    take,
  });
  return shops.map(({ _count, ...s }) => ({ ...s, products: _count.products }));
}

export async function marketHome(opts: { districtId?: string | null } = {}) {
  const [inputs, produce, near, categories, districts, popular, shops] = await Promise.all([
    prisma.marketProduct.findMany({
      where: { ...visibleProduct, kind: "INPUT", stockQty: { gt: 0 } },
      select: cardSelect,
      orderBy: { updatedAt: "desc" },
      take: 8,
    }),
    prisma.marketProduct.findMany({
      where: { ...visibleProduct, kind: "PRODUCE", stockQty: { gt: 0 } },
      select: cardSelect,
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    opts.districtId
      ? prisma.marketProduct.findMany({
          where: {
            ...visibleProduct,
            stockQty: { gt: 0 },
            seller: {
              status: "ACTIVE",
              OR: [{ districtId: opts.districtId }, { deliversTo: { has: opts.districtId } }],
            },
          },
          select: cardSelect,
          orderBy: { updatedAt: "desc" },
          take: 8,
        })
      : Promise.resolve([]),
    listCategories(),
    listDistricts(),
    popularProducts(10),
    listShops(6),
  ]);
  return { inputs, produce, near, categories, districts, popular, shops };
}

export async function getProduct(slug: string) {
  const p = await prisma.marketProduct.findFirst({
    where: { slug, ...visibleProduct },
    include: {
      category: true,
      crop: { select: { name: true } },
      seller: {
        include: { district: { select: { id: true, name: true } } },
      },
    },
  });
  if (!p) throw notFound("Product");
  const [more, similar, orders, deliveryDistricts] = await Promise.all([
    prisma.marketProduct.findMany({
      where: { ...visibleProduct, sellerId: p.sellerId, id: { not: p.id } },
      select: cardSelect,
      take: 8,
      orderBy: { updatedAt: "desc" },
    }),
    prisma.marketProduct.findMany({
      where: { ...visibleProduct, categoryId: p.categoryId, sellerId: { not: p.sellerId } },
      select: cardSelect,
      take: 8,
      orderBy: { priceLe: "asc" },
    }),
    prisma.marketOrder.count({ where: { ...REAL_ORDER, items: { some: { productId: p.id } } } }),
    p.seller.deliversTo.length
      ? prisma.district.findMany({
          where: { id: { in: p.seller.deliversTo } },
          select: { name: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
  ]);
  return {
    product: p,
    more,
    similar,
    orders,
    deliveryDistricts: deliveryDistricts.map((d) => d.name),
  };
}

export async function getShop(slug: string) {
  const shop = await prisma.marketSeller.findFirst({
    where: { slug, status: "ACTIVE" },
    include: { district: { select: { name: true } } },
  });
  if (!shop) throw notFound("Shop");
  const products = await prisma.marketProduct.findMany({
    where: { ...visibleProduct, sellerId: shop.id },
    select: cardSelect,
    orderBy: [{ kind: "asc" }, { title: "asc" }],
  });
  return { shop, products };
}

export async function listDistricts() {
  return prisma.district.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
}
