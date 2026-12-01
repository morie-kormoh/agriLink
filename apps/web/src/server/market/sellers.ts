import "server-only";
import { Prisma, prisma } from "@agrilink/db";
import { normalizeSlPhone, shopSchema, type ShopInput } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { sendSms } from "../sms";

/** Shops in AgriLink Market (module 14 §7.1): one per co-op or agro-dealer, approved by an admin. */

export function slugify(text: string): string {
  return (
    text
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "item"
  );
}

export async function uniqueSlug(
  base: string,
  exists: (slug: string) => Promise<boolean>,
): Promise<string> {
  const root = slugify(base);
  if (!(await exists(root))) return root;
  for (let i = 2; i < 50; i++) {
    const s = `${root}-${i}`;
    if (!(await exists(s))) return s;
  }
  return `${root}-${crypto.randomUUID().slice(0, 6)}`;
}

/** The actor's own shop (null if not opened yet). */
export async function shopFor(actor: Actor) {
  if (!actor.orgId) return null;
  return prisma.marketSeller.findUnique({
    where: { orgId: actor.orgId },
    include: { district: { select: { name: true } } },
  });
}

export async function requireShop(actor: Actor) {
  const s = await shopFor(actor);
  if (!s) throw new AppError("VALIDATION", "Open your shop first.", "market.errors.noShop");
  return s;
}

async function sellerKindFor(actor: Actor) {
  if (!actor.orgId) throw forbidden();
  const org = await prisma.organization.findUnique({
    where: { id: actor.orgId },
    include: { agroDealer: true },
  });
  if (!org || !org.active) throw forbidden();
  if (org.type === "COOPERATIVE" && actor.role === "COOP_ADMIN")
    return { org, kind: "COOPERATIVE" as const };
  if (org.type === "AGRO_DEALER" && actor.role === "AGRO_DEALER") {
    if (!org.agroDealer?.verified)
      throw new AppError(
        "CONFLICT",
        "Your agro-dealer shop must be verified by AgriLink before you can sell in the market.",
        "market.errors.dealerNotVerified",
      );
    return { org, kind: "AGRO_DEALER" as const };
  }
  throw forbidden("Only co-op admins and agro-dealers can open a market shop.");
}

/** Open the shop (status PENDING until an admin approves it) or update its details. */
export async function saveShop(actor: Actor, input: ShopInput) {
  if (!can(actor, "market.shop.manage")) throw forbidden();
  const data = shopSchema.parse(input);
  const { org, kind } = await sellerKindFor(actor);
  const phone = normalizeSlPhone(data.phone);
  if (!phone) throw new AppError("VALIDATION", "Enter a valid Sierra Leone mobile number.");
  const fields = {
    displayName: data.displayName,
    about: data.about || null,
    districtId: data.districtId,
    pickupAddress: data.pickupAddress,
    pickupHours: data.pickupHours || null,
    phone,
    deliversTo: [...new Set(data.deliversTo)],
    deliveryFeeLe:
      data.deliversTo.length && data.deliveryFeeLe != null
        ? new Prisma.Decimal(data.deliveryFeeLe)
        : null,
    acceptsCash: data.acceptsCash,
  };
  const before = await prisma.marketSeller.findUnique({ where: { orgId: org.id } });
  const slug =
    before?.slug ??
    (await uniqueSlug(
      data.displayName,
      async (s) => !!(await prisma.marketSeller.findUnique({ where: { slug: s } })),
    ));
  return prisma.$transaction(async (tx) => {
    const shop = await tx.marketSeller.upsert({
      where: { orgId: org.id },
      create: { orgId: org.id, kind, slug, ...fields },
      update: fields,
    });
    await audit(tx, {
      actor,
      action: before ? "market.shop_updated" : "market.shop_opened",
      entity: "MarketSeller",
      entityId: shop.id,
      before,
      after: shop,
    });
    return shop;
  });
}

// ---- Admin ---------------------------------------------------------------------------------------

export async function listSellersForAdmin(actor: Actor) {
  if (!can(actor, "market.admin")) throw forbidden();
  return prisma.marketSeller.findMany({
    include: {
      org: { select: { name: true, type: true } },
      district: { select: { name: true } },
      _count: { select: { products: true, orders: true } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
}

export async function getSellerForAdmin(actor: Actor, id: string) {
  if (!can(actor, "market.admin")) throw forbidden();
  const s = await prisma.marketSeller.findUnique({
    where: { id },
    include: {
      org: { include: { agroDealer: true } },
      district: { select: { name: true } },
      products: { orderBy: { updatedAt: "desc" }, include: { category: true } },
      orders: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!s) throw notFound("Shop");
  return s;
}

export async function setSellerStatus(
  actor: Actor,
  id: string,
  status: "ACTIVE" | "SUSPENDED",
  reason?: string | null,
) {
  if (!can(actor, "market.admin")) throw forbidden();
  if (status === "SUSPENDED" && !reason?.trim())
    throw new AppError("VALIDATION", "Give a reason for suspending the shop.");
  const before = await prisma.marketSeller.findUnique({ where: { id } });
  if (!before) throw notFound("Shop");
  const shop = await prisma.$transaction(async (tx) => {
    const s = await tx.marketSeller.update({
      where: { id },
      data: {
        status,
        statusReason: status === "SUSPENDED" ? reason!.trim() : null,
        ...(status === "ACTIVE" && !before.approvedAt
          ? { approvedById: actor.userId, approvedAt: new Date() }
          : {}),
      },
    });
    await audit(tx, {
      actor,
      action: status === "ACTIVE" ? "market.shop_approved" : "market.shop_suspended",
      entity: "MarketSeller",
      entityId: id,
      before: { status: before.status },
      after: { status, reason },
    });
    return s;
  });
  if (status === "ACTIVE" && before.status === "PENDING") {
    await sendSms(
      shop.phone,
      `AgriLink Market: your shop ${shop.displayName} is approved. Customers can now see your published products.`,
      "general",
    );
  }
  return shop;
}
