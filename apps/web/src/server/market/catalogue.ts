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
  const orderBy: Prisma.MarketProductOrderByWithRelationInput[] =
    f.sort === "price_asc"
      ? [{ priceLe: "asc" }]
      : f.sort === "price_desc"
        ? [{ priceLe: "desc" }]
        : [{ createdAt: "desc" }];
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

export async function marketHome(opts: { districtId?: string | null } = {}) {
  const [inputs, produce, near, categories, districts] = await Promise.all([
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
    prisma.district.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const sellers = await prisma.marketSeller.count({ where: { status: "ACTIVE" } });
  return { inputs, produce, near, categories, districts, sellers };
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
  const [more, deliveryDistricts] = await Promise.all([
    prisma.marketProduct.findMany({
      where: { ...visibleProduct, sellerId: p.sellerId, id: { not: p.id } },
      select: cardSelect,
      take: 4,
      orderBy: { updatedAt: "desc" },
    }),
    p.seller.deliversTo.length
      ? prisma.district.findMany({
          where: { id: { in: p.seller.deliversTo } },
          select: { name: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
  ]);
  return { product: p, more, deliveryDistricts: deliveryDistricts.map((d) => d.name) };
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
