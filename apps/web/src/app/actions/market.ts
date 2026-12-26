"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@agrilink/db";
import {
  type CheckoutInput,
  type ProductInput,
  type ShopInput,
  otpRequestSchema,
  otpVerifySchema,
  reasonSchema,
} from "@agrilink/validation";
import { LOCALE_COOKIE } from "@/i18n/request";
import { audit } from "@/server/audit";
import { requireActor } from "@/server/auth/actor";
import { listContexts } from "@/server/auth/actor";
import { createSession, destroySession, setSessionContext } from "@/server/auth/session";
import { requestOtp, verifyOtp } from "@/server/auth/otp";
import { type ActionResult, AppError, toActionError } from "@/server/errors";
import { requestMeta } from "@/server/request";
import { GUEST_CART_COOKIE, currentCartOwner, requireMarketUser } from "@/server/market/actor";
import {
  acceptCartPrice,
  addToCart,
  cartCount,
  mergeGuestCart,
  removeFromCart,
  setCartQty,
} from "@/server/market/cart";
import { placeOrders, retryOrderCheckout } from "@/server/market/checkout";
import {
  adminCancelOrder,
  advanceOrder,
  completeWithCode,
  confirmRefund,
  customerCancelOrder,
  refreshOrderPayment,
  resendPickupCode,
  sellerCancelOrder,
  simulatePayment,
} from "@/server/market/orders";
import {
  addProductPhoto,
  createProduct,
  removeProductPhoto,
  setMainPhoto,
  setProductHidden,
  setProductStatus,
  updateProduct,
} from "@/server/market/products";
import { adminRemoveShopImage, removeShopImage, setShopImage } from "@/server/market/images";
import { saveShop, setSellerStatus } from "@/server/market/sellers";
import { requestStockAlert } from "@/server/market/alerts";
import { deleteAddress, saveAddress } from "@/server/market/address";
import { addOrderItemToShop } from "@/server/market/resale";
import { addStockFromBatch, adjustStock } from "@/server/market/stock";

type R<T = undefined> = Promise<ActionResult<T>>;

async function run<T>(fn: () => Promise<T>): R<T> {
  try {
    const data = await fn();
    return { ok: true, data } as ActionResult<T>;
  } catch (e) {
    return toActionError(e);
  }
}

// ---- Sign-in (market) ----------------------------------------------------------------------------

/** Market sign-in creates the account on first use (customers sign themselves up with their phone). */
export async function requestMarketOtpAction(input: { phone: string }): R<{ phone: string }> {
  return run(async () => {
    const { phone } = otpRequestSchema.parse(input);
    const meta = await requestMeta();
    const locale = (await cookies()).get(LOCALE_COOKIE)?.value;
    const exists = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (!exists)
      await prisma.user.create({
        data: { phone, locale: locale === "kri" ? "kri" : "en" },
      });
    await requestOtp(phone, "LOGIN", { ip: meta.ip, locale });
    return { phone };
  });
}

export async function verifyMarketOtpAction(input: {
  phone: string;
  code: string;
  name?: string;
  next?: string | null;
}): R<{ redirectTo: string }> {
  return run(async () => {
    const { phone, code } = otpVerifySchema.parse(input);
    await verifyOtp(phone, code, "LOGIN");
    const user = await prisma.user.findUnique({ where: { phone } });
    if (!user || user.status === "SUSPENDED")
      throw new AppError(
        "VALIDATION",
        "That code is wrong or has expired.",
        "auth.errors.invalidCode",
      );
    const name = input.name?.trim();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        phoneVerified: true,
        lastLoginAt: new Date(),
        ...(name && !user.name ? { name: name.slice(0, 80) } : {}),
      },
    });
    const meta = await requestMeta();
    const session = await createSession(user.id, meta);
    const contexts = await listContexts(user.id);
    // Pick a workspace so portal links keep working; the market itself only needs the session.
    const pick = contexts.length === 1 ? contexts[0]! : null;
    if (pick) await setSessionContext(session.id, pick.orgId, pick.role);
    await audit(prisma, {
      actor: { userId: user.id, role: pick?.role ?? "CUSTOMER", orgId: pick?.orgId ?? null },
      action: "auth.login_market",
      entity: "User",
      entityId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    const jar = await cookies();
    const guest = jar.get(GUEST_CART_COOKIE)?.value;
    if (guest) {
      await mergeGuestCart(guest, user.id);
      jar.delete(GUEST_CART_COOKIE);
    }
    const next =
      input.next && input.next.startsWith("/market") && !input.next.startsWith("//")
        ? input.next
        : "/market";
    return { redirectTo: next };
  });
}

export async function marketLogoutAction(): Promise<void> {
  await destroySession();
  redirect("/market");
}

export async function updateMarketNameAction(input: { name: string }): R {
  return run(async () => {
    const u = await requireMarketUser();
    const name = input.name.trim().slice(0, 80);
    if (name.length < 2) throw new AppError("VALIDATION", "Enter your name.");
    await prisma.user.update({ where: { id: u.userId }, data: { name } });
    revalidatePath("/market/account");
    return undefined;
  });
}

export async function saveAddressAction(input: { districtId: string; address: string }): R {
  return run(async () => {
    const u = await requireMarketUser();
    if (!input.address.trim() && !input.districtId) await deleteAddress(u.userId);
    else await saveAddress(u.userId, input);
    revalidatePath("/market/account");
    return undefined;
  });
}

/** "Tell me when it's back" on a sold-out product. */
export async function requestStockAlertAction(productId: string): R {
  return run(async () => {
    await requestStockAlert((await requireMarketUser()).userId, productId);
    return undefined;
  });
}

/** Agro-dealer: sell produce from a completed co-op order in the dealer's own shop. */
export async function addOrderItemToShopAction(input: {
  orderRef: string;
  itemId: string;
  priceLe: string;
}): R<{ productId: string }> {
  return run(async () => {
    const { actor } = await requireActor(["AGRO_DEALER"]);
    const p = await addOrderItemToShop(actor, input);
    revalidatePath("/dealer/market", "layout");
    revalidatePath(`/market/orders/${input.orderRef}`);
    return { productId: p.id };
  });
}

// ---- Cart ----------------------------------------------------------------------------------------

export async function addToCartAction(input: {
  productId: string;
  qty: number | string;
}): R<{ count: number }> {
  return run(async () => {
    const owner = await currentCartOwner(true);
    const count = await addToCart(owner!, input);
    revalidatePath("/market", "layout");
    return { count };
  });
}

export async function setCartQtyAction(input: { productId: string; qty: number | string }): R {
  return run(async () => {
    const owner = await currentCartOwner();
    if (!owner) throw new AppError("NOT_FOUND", "Cart not found.");
    await setCartQty(owner, input);
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function removeFromCartAction(productId: string): R {
  return run(async () => {
    const owner = await currentCartOwner();
    if (owner) await removeFromCart(owner, productId);
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function acceptCartPriceAction(productId: string): R {
  return run(async () => {
    const owner = await currentCartOwner();
    if (owner) await acceptCartPrice(owner, productId);
    revalidatePath("/market/cart");
    return undefined;
  });
}

export async function cartCountAction(): Promise<number> {
  return cartCount(await currentCartOwner());
}

// ---- Checkout and orders (customer) --------------------------------------------------------------

export async function placeOrdersAction(input: CheckoutInput): R<{ groupRef: string }> {
  return run(async () => {
    const u = await requireMarketUser();
    const r = await placeOrders(u, input);
    revalidatePath("/market", "layout");
    return { groupRef: r.groupRef };
  });
}

export async function simulatePaymentAction(ref: string): R {
  return run(async () => {
    await simulatePayment(await requireMarketUser(), ref);
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function refreshOrderPaymentAction(ref: string): R {
  return run(async () => {
    await refreshOrderPayment(await requireMarketUser(), ref);
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function retryCheckoutAction(ref: string): R<{ url: string | null }> {
  return run(async () => ({ url: await retryOrderCheckout(await requireMarketUser(), ref) }));
}

export async function customerCancelAction(ref: string, reason: string): R {
  return run(async () => {
    await customerCancelOrder(await requireMarketUser(), ref, reason);
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function resendPickupCodeAction(ref: string): R {
  return run(async () => {
    await resendPickupCode(await requireMarketUser(), ref);
    return undefined;
  });
}

// ---- Seller --------------------------------------------------------------------------------------

function sellerPrefix(role: string) {
  return role === "AGRO_DEALER" ? "/dealer/market" : "/coop/market";
}

export async function saveShopAction(input: ShopInput): R {
  return run(async () => {
    const { actor } = await requireActor();
    await saveShop(actor, input);
    revalidatePath(sellerPrefix(actor.role), "layout");
    return undefined;
  });
}

export async function saveProductAction(
  input: ProductInput & { unitSizeKg?: number | null },
  id?: string,
): R<{ id: string }> {
  return run(async () => {
    const { actor } = await requireActor();
    const p = id ? await updateProduct(actor, id, input) : await createProduct(actor, input);
    revalidatePath(sellerPrefix(actor.role), "layout");
    revalidatePath("/market", "layout");
    return { id: p.id };
  });
}

export async function setProductStatusAction(
  id: string,
  status: "ACTIVE" | "PAUSED" | "ARCHIVED",
): R {
  return run(async () => {
    const { actor } = await requireActor();
    await setProductStatus(actor, id, status);
    revalidatePath(sellerPrefix(actor.role), "layout");
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function addPhotoAction(id: string, dataUrl: string): R {
  return run(async () => {
    const { actor } = await requireActor();
    await addProductPhoto(actor, id, dataUrl);
    revalidatePath(sellerPrefix(actor.role), "layout");
    return undefined;
  });
}

export async function removePhotoAction(id: string, sort: number): R {
  return run(async () => {
    const { actor } = await requireActor();
    await removeProductPhoto(actor, id, sort);
    revalidatePath(sellerPrefix(actor.role), "layout");
    return undefined;
  });
}

export async function setMainPhotoAction(id: string, sort: number): R {
  return run(async () => {
    const { actor } = await requireActor();
    await setMainPhoto(actor, id, sort);
    revalidatePath(sellerPrefix(actor.role), "layout");
    return undefined;
  });
}

const shopImageKind = z.enum(["LOGO", "COVER"]);

export async function setShopImageAction(kind: "LOGO" | "COVER", dataUrl: string): R {
  return run(async () => {
    const { actor } = await requireActor();
    await setShopImage(actor, shopImageKind.parse(kind), dataUrl);
    revalidatePath(sellerPrefix(actor.role), "layout");
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function removeShopImageAction(kind: "LOGO" | "COVER"): R {
  return run(async () => {
    const { actor } = await requireActor();
    await removeShopImage(actor, shopImageKind.parse(kind));
    revalidatePath(sellerPrefix(actor.role), "layout");
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function adminRemoveShopImageAction(
  sellerId: string,
  kind: "LOGO" | "COVER",
  reason: string,
): R {
  return run(async () => {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    await adminRemoveShopImage(
      actor,
      sellerId,
      shopImageKind.parse(kind),
      reasonSchema.parse({ reason }).reason,
    );
    revalidatePath("/admin/market", "layout");
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function addStockFromBatchAction(input: {
  productId: string;
  batchId: string;
  qty: number | string;
}): R {
  return run(async () => {
    const { actor } = await requireActor();
    await addStockFromBatch(actor, input);
    revalidatePath(sellerPrefix(actor.role), "layout");
    return undefined;
  });
}

export async function adjustStockAction(input: {
  productId: string;
  type: "RESTOCK" | "ADJUST";
  qty: number | string;
  note?: string | null;
}): R {
  return run(async () => {
    const { actor } = await requireActor();
    await adjustStock(actor, input);
    revalidatePath(sellerPrefix(actor.role), "layout");
    return undefined;
  });
}

export async function advanceOrderAction(ref: string, to: "PREPARING" | "READY"): R {
  return run(async () => {
    const { actor } = await requireActor();
    await advanceOrder(actor, ref, to);
    revalidatePath(sellerPrefix(actor.role), "layout");
    return undefined;
  });
}

export async function completeOrderAction(ref: string, code: string): R {
  return run(async () => {
    const { actor } = await requireActor();
    await completeWithCode(actor, ref, { code });
    revalidatePath(sellerPrefix(actor.role), "layout");
    return undefined;
  });
}

export async function sellerCancelAction(ref: string, reason: string): R {
  return run(async () => {
    const { actor } = await requireActor();
    await sellerCancelOrder(actor, ref, reasonSchema.parse({ reason }).reason);
    revalidatePath(sellerPrefix(actor.role), "layout");
    return undefined;
  });
}

export async function confirmRefundAction(ref: string, note: string): R {
  return run(async () => {
    const { actor } = await requireActor();
    await confirmRefund(actor, ref, reasonSchema.parse({ reason: note }).reason);
    revalidatePath(sellerPrefix(actor.role), "layout");
    return undefined;
  });
}

// ---- Admin ---------------------------------------------------------------------------------------

export async function setSellerStatusAction(
  id: string,
  status: "ACTIVE" | "SUSPENDED",
  reason?: string,
): R {
  return run(async () => {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    await setSellerStatus(actor, id, status, reason);
    revalidatePath("/admin/market", "layout");
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function setProductHiddenAction(id: string, reason: string | null): R {
  return run(async () => {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    await setProductHidden(actor, id, reason);
    revalidatePath("/admin/market", "layout");
    revalidatePath("/market", "layout");
    return undefined;
  });
}

export async function adminCancelOrderAction(ref: string, reason: string): R {
  return run(async () => {
    const { actor } = await requireActor(["SUPER_ADMIN"]);
    await adminCancelOrder(actor, ref, reasonSchema.parse({ reason }).reason);
    revalidatePath("/admin/market", "layout");
    return undefined;
  });
}
