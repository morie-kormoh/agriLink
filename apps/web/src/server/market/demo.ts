import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import type { Actor } from "@agrilink/validation/permissions";
import { slugify } from "./sellers";
import { addStockFromBatch } from "./stock";

/**
 * Demo only (called from "Reset demo"): the Bombali co-op and Makeni Agro shops, open and stocked.
 * The co-op's rice comes from the batch the reset has just paid, so the provenance tag is real.
 */
const DEALER_PHONE = "+23276000040";

const DEALER_PRODUCTS: {
  title: string;
  cat: string;
  unit: string;
  price: number;
  stock: number;
  desc: string;
}[] = [
  {
    title: "NPK 15-15-15 fertiliser (50 kg)",
    cat: "fertiliser",
    unit: "bag",
    price: 350,
    stock: 40,
    desc: "Balanced fertiliser for rice and groundnut. Apply at planting.",
  },
  {
    title: "Urea fertiliser (50 kg)",
    cat: "fertiliser",
    unit: "bag",
    price: 320,
    stock: 30,
    desc: "Top-dressing for rice at tillering.",
  },
  {
    title: "NERICA rice seed (10 kg)",
    cat: "seed",
    unit: "bag",
    price: 120,
    stock: 25,
    desc: "Upland NERICA variety, certified seed.",
  },
  {
    title: "Groundnut seed (5 kg)",
    cat: "seed",
    unit: "bag",
    price: 90,
    stock: 20,
    desc: "Shelled groundnut seed for the main season.",
  },
  {
    title: "Herbicide (1 L)",
    cat: "crop-protection",
    unit: "bottle",
    price: 75,
    stock: 15,
    desc: "Follow the label. Wear gloves and a mask when spraying.",
  },
  {
    title: "Cutlass",
    cat: "tools",
    unit: "each",
    price: 45,
    stock: 30,
    desc: "Forged steel cutlass with wooden handle.",
  },
];

async function cat(slug: string) {
  return prisma.marketCategory.findUniqueOrThrow({ where: { slug } });
}

async function ensureShop(
  orgId: string,
  kind: "COOPERATIVE" | "AGRO_DEALER",
  data: {
    displayName: string;
    districtId: string;
    pickupAddress: string;
    phone: string;
    about: string;
    deliversTo: string[];
    deliveryFeeLe: number | null;
  },
) {
  const existing = await prisma.marketSeller.findUnique({ where: { orgId } });
  if (existing) {
    return prisma.marketSeller.update({
      where: { id: existing.id },
      data: { status: "ACTIVE", statusReason: null },
    });
  }
  let slug = slugify(data.displayName);
  if (await prisma.marketSeller.findUnique({ where: { slug } }))
    slug = `${slug}-${orgId.slice(-4)}`;
  return prisma.marketSeller.create({
    data: {
      orgId,
      kind,
      slug,
      displayName: data.displayName,
      about: data.about,
      districtId: data.districtId,
      pickupAddress: data.pickupAddress,
      pickupHours: "Mon–Sat 8:00–17:00",
      phone: data.phone,
      deliversTo: data.deliversTo,
      deliveryFeeLe: data.deliveryFeeLe != null ? new Prisma.Decimal(data.deliveryFeeLe) : null,
      acceptsCash: true,
      status: "ACTIVE",
      approvedAt: new Date(),
      approvedById: "demo",
    },
  });
}

export async function resetMarketDemo(opts: { staff: Actor; manager: Actor; batchId: string }) {
  const coopOrg = await prisma.organization.findUniqueOrThrow({
    where: { id: opts.manager.orgId! },
  });
  const dealerUser = await prisma.user.findUnique({
    where: { phone: DEALER_PHONE },
    include: { memberships: { where: { role: "AGRO_DEALER" }, include: { org: true } } },
  });
  const dealerOrg = dealerUser?.memberships[0]?.org ?? null;
  const districts = await prisma.district.findMany({
    where: { code: { in: ["BOM", "WAU", "TON", "PLK"] } },
  });
  const bom = districts.find((d) => d.code === "BOM");
  if (!bom) return;

  // Start clean: demo orders, carts and stock history go; listings stay.
  const sellerOrgIds = [coopOrg.id, ...(dealerOrg ? [dealerOrg.id] : [])];
  await prisma.marketOrder.deleteMany({ where: { seller: { orgId: { in: sellerOrgIds } } } });
  await prisma.marketCartItem.deleteMany({
    where: { product: { seller: { orgId: { in: sellerOrgIds } } } },
  });
  // Orders are gone, so nothing is held any more.
  await prisma.marketProduct.updateMany({
    where: { seller: { orgId: { in: sellerOrgIds } } },
    data: { heldQty: 0 },
  });

  const coopShop = await ensureShop(coopOrg.id, "COOPERATIVE", {
    displayName: "Bombali Rice Farmers Co-op",
    districtId: bom.id,
    pickupAddress: "Co-op store, Masongbo Road, Makeni",
    phone: "+23276000002",
    about:
      "Local rice bought from our member farmers in Bombali, dried and bagged at the co-op store.",
    deliversTo: districts.filter((d) => d.code === "BOM" || d.code === "TON").map((d) => d.id),
    deliveryFeeLe: 50,
  });
  const rice = await prisma.crop.findUnique({ where: { code: "RICE" } });
  if (rice) {
    let product = await prisma.marketProduct.findFirst({
      where: { sellerId: coopShop.id, cropId: rice.id },
    });
    product ??= await prisma.marketProduct.create({
      data: {
        sellerId: coopShop.id,
        categoryId: (await cat("rice")).id,
        kind: "PRODUCE",
        slug: `bombali-local-rice-${coopShop.id.slice(-4)}`,
        title: "Bombali local rice, parboiled (50 kg)",
        description:
          "Parboiled local rice from member farmers. Cleaned and bagged at the co-op store.",
        unit: "bag (50 kg)",
        unitSizeKg: new Prisma.Decimal(50),
        priceLe: new Prisma.Decimal(450),
        cropId: rice.id,
        createdById: opts.manager.userId,
      },
    });
    // The rice listing is restocked from the batch the reset just paid (so its provenance is real).
    await prisma.marketStockMove.deleteMany({ where: { productId: product.id } });
    await prisma.marketProduct.update({
      where: { id: product.id },
      data: {
        status: "ACTIVE",
        hiddenReason: null,
        stockQty: 0,
        sourceSummary: Prisma.DbNull,
        grade: null, // the seeded listing is grade A, the rice bought by the reset has no grade
      },
    });
    try {
      await addStockFromBatch(opts.staff, {
        productId: product.id,
        batchId: opts.batchId,
        qty: 10,
      });
    } catch (e) {
      console.error("[market demo] could not add rice stock:", (e as Error).message);
    }
  }

  if (dealerOrg && dealerUser) {
    const dealerShop = await ensureShop(dealerOrg.id, "AGRO_DEALER", {
      displayName: "Makeni Agro Inputs",
      districtId: bom.id,
      pickupAddress: "14 Azzolini Highway, Makeni",
      phone: DEALER_PHONE,
      about: "Certified seed, fertiliser and tools for Bombali farmers.",
      deliversTo: [],
      deliveryFeeLe: null,
    });
    // Seeded shops already have listings: just restock them.
    const existing = await prisma.marketProduct.findMany({
      where: { sellerId: dealerShop.id, status: { not: "ARCHIVED" } },
    });
    if (existing.length) {
      for (const p of existing) {
        await prisma.marketProduct.update({
          where: { id: p.id },
          data: { stockQty: 25, status: "ACTIVE" },
        });
        await prisma.marketStockMove.create({
          data: {
            productId: p.id,
            type: "RESTOCK",
            qty: 25,
            note: "Demo stock",
            byId: dealerUser.id,
          },
        });
      }
      return;
    }
    for (const d of DEALER_PRODUCTS) {
      const slug = `${slugify(d.title)}-${dealerShop.id.slice(-4)}`;
      const p = await prisma.marketProduct.upsert({
        where: { slug },
        create: {
          sellerId: dealerShop.id,
          categoryId: (await cat(d.cat)).id,
          kind: "INPUT",
          slug,
          title: d.title,
          description: d.desc,
          unit: d.unit,
          priceLe: new Prisma.Decimal(d.price),
          status: "ACTIVE",
          createdById: dealerUser.id,
        },
        update: { status: "ACTIVE", hiddenReason: null },
      });
      await prisma.marketProduct.update({ where: { id: p.id }, data: { stockQty: d.stock } });
      await prisma.marketStockMove.create({
        data: {
          productId: p.id,
          type: "RESTOCK",
          qty: d.stock,
          note: "Demo stock",
          byId: dealerUser.id,
        },
      });
    }
  }
}
