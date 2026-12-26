import "server-only";
import { type ShopImageKind, prisma } from "@agrilink/db";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { requireShop } from "./sellers";

/** Pictures in the market: checks shared by product photos and the shop's logo and cover. */

export const MAX_PHOTO_BYTES = 300 * 1024;

/** The first bytes must match the type the browser claims. */
function looksLike(mime: string, b: Buffer) {
  if (mime === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (mime === "image/png") return b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  return b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";
}

/** Read a picture sent as a data URL (the browser compresses it first). */
export function parseImage(dataUrl: string) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  const data = m ? Buffer.from(m[2]!, "base64") : null;
  if (!m || !data || !looksLike(m[1]!, data))
    throw new AppError("VALIDATION", "Photo must be JPEG, PNG or WebP.");
  if (data.length > MAX_PHOTO_BYTES)
    throw new AppError("VALIDATION", "Photo is too large (max 300 KB after compression).");
  return { mime: m[1]!, data };
}

const stamp = (kind: ShopImageKind, at: Date | null) =>
  kind === "LOGO" ? { logoAt: at } : { coverAt: at };

/** Set the logo or cover of the actor's own shop. */
export async function setShopImage(actor: Actor, kind: ShopImageKind, dataUrl: string) {
  if (!can(actor, "market.shop.manage")) throw forbidden();
  const shop = await requireShop(actor);
  const image = parseImage(dataUrl);
  await prisma.$transaction(async (tx) => {
    await tx.marketShopImage.upsert({
      where: { sellerId_kind: { sellerId: shop.id, kind } },
      create: { sellerId: shop.id, kind, ...image },
      update: image,
    });
    await tx.marketSeller.update({ where: { id: shop.id }, data: stamp(kind, new Date()) });
    await audit(tx, {
      actor,
      action: "market.shop_image_set",
      entity: "MarketSeller",
      entityId: shop.id,
      after: { kind },
    });
  });
}

async function remove(actor: Actor, sellerId: string, kind: ShopImageKind, reason?: string) {
  await prisma.$transaction(async (tx) => {
    const gone = await tx.marketShopImage.deleteMany({ where: { sellerId, kind } });
    if (!gone.count) return;
    await tx.marketSeller.update({ where: { id: sellerId }, data: stamp(kind, null) });
    await audit(tx, {
      actor,
      action: "market.shop_image_removed",
      entity: "MarketSeller",
      entityId: sellerId,
      after: { kind, ...(reason ? { reason } : {}) },
    });
  });
}

export async function removeShopImage(actor: Actor, kind: ShopImageKind) {
  if (!can(actor, "market.shop.manage")) throw forbidden();
  await remove(actor, (await requireShop(actor)).id, kind);
}

/** Admin: take down a logo or cover that breaks the rules. */
export async function adminRemoveShopImage(
  actor: Actor,
  sellerId: string,
  kind: ShopImageKind,
  reason: string,
) {
  if (!can(actor, "market.admin")) throw forbidden();
  if (!(await prisma.marketSeller.count({ where: { id: sellerId } }))) throw notFound("Shop");
  await remove(actor, sellerId, kind, reason);
}

export async function getShopImage(sellerId: string, kind: ShopImageKind) {
  return prisma.marketShopImage.findUnique({
    where: { sellerId_kind: { sellerId, kind } },
    select: { mime: true, data: true },
  });
}
