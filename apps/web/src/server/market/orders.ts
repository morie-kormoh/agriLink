import "server-only";
import { type OrderStatus, Prisma, prisma, type Tx } from "@agrilink/db";
import { formatLe, pickupCodeSchema } from "@agrilink/validation";
import { type Actor, can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { hmac, randomDigits, safeEqual } from "../crypto";
import { AppError, forbidden, notFound } from "../errors";
import { hitRateLimit } from "../rate-limit";
import { sendStockAlerts } from "./alerts";
import { notify } from "../notify/service";
import { paymentMode } from "../payments/adapters";
import { tenkipayAdapter } from "../payments/accounts";
import type { MarketUser } from "./actor";

/**
 * Order life cycle (module 14 §7–8).
 * Stock rule: `heldQty` counts everything in open orders (PENDING_PAYMENT … READY). Completing moves
 * it out of held (sold); cancelling or expiring returns it to `stockQty`.
 */

export const OPEN_STATUSES: OrderStatus[] = [
  "PENDING_PAYMENT",
  "PLACED",
  "PAID",
  "PREPARING",
  "READY",
];
export const SYSTEM = { userId: "system", role: "SUPER_ADMIN", orgId: null } as Actor;
export const CODE_MAX_ATTEMPTS = 5;
export const CODE_LOCK_MINUTES = 15;
export const CASH_HOLD_HOURS = 48;
export const PAY_HOLD_MINUTES = 30;

const orderInclude = {
  items: true,
  seller: { include: { district: { select: { name: true } } } },
  events: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.MarketOrderInclude;
export type FullOrder = Prisma.MarketOrderGetPayload<{ include: typeof orderInclude }>;

export function pickupCodeHash(orderId: string, code: string) {
  return hmac(`market-pickup:${orderId}:${code}`);
}

async function logEvent(
  tx: Tx,
  orderId: string,
  status: OrderStatus,
  byId: string | null,
  note?: string | null,
) {
  await tx.marketOrderEvent.create({ data: { orderId, status, byId, note: note ?? null } });
}

async function releaseStock(tx: Tx, orderId: string, byId: string, note: string) {
  const items = await tx.marketOrderItem.findMany({ where: { orderId } });
  for (const it of items) {
    await tx.$executeRaw`
      UPDATE "MarketProduct"
      SET "heldQty" = GREATEST("heldQty" - ${it.qty}, 0), "stockQty" = "stockQty" + ${it.qty}, "updatedAt" = now()
      WHERE "id" = ${it.productId}`;
    await tx.marketStockMove.create({
      data: { productId: it.productId, type: "RELEASE", qty: it.qty, orderId, note, byId },
    });
  }
}

/** Stock came back: tell people who asked. */
async function alertsForOrder(orderId: string) {
  const items = await prisma.marketOrderItem.findMany({
    where: { orderId },
    select: { productId: true },
  });
  await sendStockAlerts(items.map((i) => i.productId));
}

/** Try to hold stock again (a payment arrived after the hold expired). False if any item is gone. */
async function reHoldStock(tx: Tx, orderId: string): Promise<boolean> {
  const items = await tx.marketOrderItem.findMany({ where: { orderId } });
  for (const it of items) {
    const n = await tx.$executeRaw`
      UPDATE "MarketProduct" SET "stockQty" = "stockQty" - ${it.qty}, "heldQty" = "heldQty" + ${it.qty}
      WHERE "id" = ${it.productId} AND "stockQty" >= ${it.qty}`;
    if (n !== 1) return false;
    await tx.marketStockMove.create({
      data: {
        productId: it.productId,
        type: "HOLD",
        qty: it.qty.negated(),
        orderId,
        note: "late payment",
        byId: "system",
      },
    });
  }
  return true;
}

/** New pickup code: stored hashed, sent to the customer by SMS. */
export async function issuePickupCode(order: {
  id: string;
  ref: string;
  customerPhone: string;
  fulfilment: string;
  seller: { displayName: string; pickupAddress: string; pickupHours: string | null };
}) {
  const code = randomDigits(6);
  await prisma.marketOrder.update({
    where: { id: order.id },
    data: {
      pickupCodeHash: pickupCodeHash(order.id, code),
      codeFailedCount: 0,
      codeLockedUntil: null,
    },
  });
  await notify({
    phone: order.customerPhone,
    template: "market.pickupCode",
    vars: {
      ref: order.ref,
      code,
      delivery: order.fulfilment === "DELIVERY" ? "yes" : "no",
      place: `${order.seller.displayName}, ${order.seller.pickupAddress}`,
    },
  });
}

async function notifySellerNewOrder(order: FullOrder) {
  const items = order.items.map((i) => `${i.qty.toString()} ${i.unit} ${i.title}`).join(", ");
  await notify({
    phone: order.seller.phone,
    template: "market.newOrder",
    vars: {
      ref: order.ref,
      customer: order.customerName,
      items: items.length > 140 ? `${items.slice(0, 137)}...` : items,
      total: formatLe(order.totalLe),
    },
  });
}

/**
 * Payment confirmed (TenkiPay webhook/status check, or the simulated payment in mock mode).
 * Applies once. A payment that arrives after expiry still counts if the stock is still there;
 * otherwise the order is cancelled and flagged so the seller refunds the customer.
 */
export async function markOrderPaid(orderId: string, note = "TenkiPay"): Promise<boolean> {
  const result = await prisma.$transaction(
    async (tx) => {
      const o = await tx.marketOrder.findUnique({ where: { id: orderId } });
      if (!o || o.payMethod !== "TENKIPAY") return null;
      if (o.status === "PENDING_PAYMENT") {
        const n = await tx.marketOrder.updateMany({
          where: { id: o.id, status: "PENDING_PAYMENT" },
          data: { status: "PAID", paidAt: new Date(), holdExpiresAt: null },
        });
        if (n.count !== 1) return null;
        await logEvent(tx, o.id, "PAID", null, note);
        return "PAID" as const;
      }
      if (o.status === "EXPIRED") {
        const held = await reHoldStock(tx, o.id);
        if (held) {
          await tx.marketOrder.update({
            where: { id: o.id },
            data: { status: "PAID", paidAt: new Date(), holdExpiresAt: null },
          });
          await logEvent(tx, o.id, "PAID", null, `${note} (after the hold expired)`);
          return "PAID" as const;
        }
        await tx.marketOrder.update({
          where: { id: o.id },
          data: {
            status: "CANCELLED",
            paidAt: new Date(),
            cancelReason: "Paid after the hold expired and the stock was sold.",
            flagged:
              "Refund due: paid after the hold expired and the stock was no longer available.",
          },
        });
        await logEvent(tx, o.id, "CANCELLED", null, "Paid late, stock gone: refund due");
        return "LATE" as const;
      }
      return null;
    },
    { timeout: 15_000 },
  );
  if (!result) return false;
  const order = await prisma.marketOrder.findUniqueOrThrow({
    where: { id: orderId },
    include: orderInclude,
  });
  await audit(prisma, {
    actor: SYSTEM,
    action: result === "PAID" ? "market.order_paid" : "market.order_paid_late",
    entity: "MarketOrder",
    entityId: orderId,
    after: { ref: order.ref, totalLe: order.totalLe.toFixed(2) },
  });
  if (result === "PAID") {
    await issuePickupCode(order);
    await notifySellerNewOrder(order);
  } else {
    await notify({
      phone: order.customerPhone,
      template: "market.soldOut",
      vars: { ref: order.ref, amount: formatLe(order.totalLe), shop: order.seller.displayName },
    });
    await notify({
      phone: order.seller.phone,
      template: "market.refundCustomer",
      vars: { ref: order.ref, amount: formatLe(order.totalLe), customer: order.customerName },
    });
  }
  return true;
}

/** Cash orders are confirmed when placed. */
export async function confirmCashOrder(orderId: string) {
  const order = await prisma.marketOrder.findUniqueOrThrow({
    where: { id: orderId },
    include: orderInclude,
  });
  await issuePickupCode(order);
  await notifySellerNewOrder(order);
}

/** Unpaid TenkiPay orders after 30 minutes, and cash orders nobody prepared within 48 hours. */
export async function expireUnpaid(now = new Date()) {
  const due = await prisma.marketOrder.findMany({
    where: { status: { in: ["PENDING_PAYMENT", "PLACED"] }, holdExpiresAt: { lt: now } },
    select: { id: true },
    take: 200,
  });
  let expired = 0;
  for (const { id } of due) {
    const done = await prisma.$transaction(async (tx) => {
      const n = await tx.marketOrder.updateMany({
        where: { id, status: { in: ["PENDING_PAYMENT", "PLACED"] }, holdExpiresAt: { lt: now } },
        data: { status: "EXPIRED" },
      });
      if (n.count !== 1) return false;
      await releaseStock(tx, id, "system", "hold expired");
      await logEvent(tx, id, "EXPIRED", null, "Not paid in time");
      return true;
    });
    if (done) {
      expired++;
      const o = await prisma.marketOrder.findUniqueOrThrow({ where: { id } });
      await notify({ phone: o.customerPhone, template: "market.expired", vars: { ref: o.ref } });
      await alertsForOrder(id);
    }
  }
  return { expired };
}

let lastLazyExpiry = 0;
/** Called on page loads too, because Vercel Hobby can't run the job every few minutes. */
export async function expireUnpaidLazily() {
  if (Date.now() - lastLazyExpiry < 60_000) return;
  lastLazyExpiry = Date.now();
  try {
    await expireUnpaid();
  } catch (e) {
    console.error("[market] lazy expiry failed:", (e as Error).message);
  }
}

// ---- Seller actions ------------------------------------------------------------------------------

async function sellerOrder(actor: Actor, ref: string) {
  if (!can(actor, "market.order.fulfil") || !actor.orgId) throw forbidden();
  const o = await prisma.marketOrder.findUnique({ where: { ref }, include: orderInclude });
  if (!o || o.seller.orgId !== actor.orgId) throw notFound("Order");
  return o;
}

const NEXT: Record<"PREPARING" | "READY", OrderStatus[]> = {
  PREPARING: ["PAID", "PLACED"],
  READY: ["PAID", "PLACED", "PREPARING"],
};

export async function advanceOrder(actor: Actor, ref: string, to: "PREPARING" | "READY") {
  const o = await sellerOrder(actor, ref);
  if (!NEXT[to].includes(o.status))
    throw new AppError("CONFLICT", `This order is ${o.status.toLowerCase().replace("_", " ")}.`);
  await prisma.$transaction(async (tx) => {
    const n = await tx.marketOrder.updateMany({
      where: { id: o.id, status: o.status },
      data: { status: to, ...(to === "PREPARING" ? { holdExpiresAt: null } : {}) },
    });
    if (n.count !== 1) throw new AppError("CONFLICT", "The order changed. Refresh and try again.");
    await logEvent(tx, o.id, to, actor.userId);
    await audit(tx, {
      actor,
      action: `market.order_${to.toLowerCase()}`,
      entity: "MarketOrder",
      entityId: o.id,
      before: { status: o.status },
      after: { status: to },
    });
  });
  if (to === "READY") {
    await notify({
      phone: o.customerPhone,
      template: "market.ready",
      vars: {
        ref: o.ref,
        delivery: o.fulfilment === "DELIVERY" ? "yes" : "no",
        place:
          o.fulfilment === "DELIVERY"
            ? o.seller.displayName
            : `${o.seller.displayName}, ${o.seller.pickupAddress}${o.seller.pickupHours ? ` (${o.seller.pickupHours})` : ""}`,
      },
    });
  }
}

/** Hand-over: the customer's 6-digit code completes the order (cash is taken at the same time). */
export async function completeWithCode(actor: Actor, ref: string, input: { code: string }) {
  const { code } = pickupCodeSchema.parse(input);
  const o = await sellerOrder(actor, ref);
  if (!["PAID", "PLACED", "PREPARING", "READY"].includes(o.status))
    throw new AppError("CONFLICT", "This order can't be completed now.");
  if (o.codeLockedUntil && o.codeLockedUntil > new Date())
    throw new AppError(
      "LOCKED",
      `Too many wrong codes. Try again after ${o.codeLockedUntil.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`,
      "market.errors.codeLocked",
    );
  if (!o.pickupCodeHash || !safeEqual(o.pickupCodeHash, pickupCodeHash(o.id, code))) {
    const failed = o.codeFailedCount + 1;
    const lock = failed >= CODE_MAX_ATTEMPTS;
    await prisma.marketOrder.update({
      where: { id: o.id },
      data: {
        codeFailedCount: lock ? 0 : failed,
        codeLockedUntil: lock ? new Date(Date.now() + CODE_LOCK_MINUTES * 60_000) : null,
      },
    });
    await audit(prisma, {
      actor,
      action: "market.pickup_code_wrong",
      entity: "MarketOrder",
      entityId: o.id,
      after: { failed },
    });
    throw new AppError(
      lock ? "LOCKED" : "VALIDATION",
      lock
        ? `Too many wrong codes. The order is locked for ${CODE_LOCK_MINUTES} minutes.`
        : "That code is wrong. Ask the customer to check their SMS.",
      lock ? "market.errors.codeLocked" : "market.errors.codeWrong",
    );
  }
  await prisma.$transaction(async (tx) => {
    const n = await tx.marketOrder.updateMany({
      where: { id: o.id, status: o.status },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        codeFailedCount: 0,
        ...(o.payMethod === "CASH_ON_PICKUP" ? { paidAt: new Date() } : {}),
      },
    });
    if (n.count !== 1) throw new AppError("CONFLICT", "The order changed. Refresh and try again.");
    for (const it of o.items) {
      await tx.$executeRaw`
        UPDATE "MarketProduct" SET "heldQty" = GREATEST("heldQty" - ${it.qty}, 0), "updatedAt" = now()
        WHERE "id" = ${it.productId}`;
      await tx.marketStockMove.create({
        data: {
          productId: it.productId,
          type: "SALE",
          qty: new Prisma.Decimal(0),
          orderId: o.id,
          note: `${o.ref}: ${it.qty.toString()} ${it.unit} sold`,
          byId: actor.userId,
        },
      });
    }
    await logEvent(tx, o.id, "COMPLETED", actor.userId);
    await audit(tx, {
      actor,
      action: "market.order_completed",
      entity: "MarketOrder",
      entityId: o.id,
      after: { ref: o.ref, totalLe: o.totalLe.toFixed(2) },
    });
  });
  await notify({
    phone: o.customerPhone,
    template: "market.completed",
    vars: { ref: o.ref, shop: o.seller.displayName },
  });
}

/** Cancel: the customer before preparation starts; the seller any time before completion. */
async function cancel(
  order: FullOrder,
  by: { actor: Actor; who: "CUSTOMER" | "SELLER" | "ADMIN" },
  reason: string,
) {
  const paid = !!order.paidAt && order.payMethod === "TENKIPAY";
  await prisma.$transaction(async (tx) => {
    const n = await tx.marketOrder.updateMany({
      where: { id: order.id, status: order.status },
      data: {
        status: "CANCELLED",
        cancelReason: reason,
        holdExpiresAt: null,
        ...(paid ? { flagged: `Refund due: cancelled by ${by.who.toLowerCase()}.` } : {}),
      },
    });
    if (n.count !== 1) throw new AppError("CONFLICT", "The order changed. Refresh and try again.");
    await releaseStock(tx, order.id, by.actor.userId, `cancelled: ${reason}`);
    await logEvent(tx, order.id, "CANCELLED", by.actor.userId, reason);
    await audit(tx, {
      actor: by.actor,
      action: "market.order_cancelled",
      entity: "MarketOrder",
      entityId: order.id,
      before: { status: order.status },
      after: { reason, by: by.who, refundDue: paid },
    });
  });
  await alertsForOrder(order.id);
  const refund = paid ? formatLe(order.totalLe) : "none";
  await notify({
    phone: order.customerPhone,
    template: "market.cancelled",
    vars: { ref: order.ref, reason, refund, shop: order.seller.displayName },
  });
  if (by.who !== "SELLER")
    await notify({
      phone: order.seller.phone,
      template: "market.cancelledSeller",
      vars: { ref: order.ref, by: by.who === "CUSTOMER" ? "customer" : "team", reason, refund },
    });
}

export async function sellerCancelOrder(actor: Actor, ref: string, reason: string) {
  const o = await sellerOrder(actor, ref);
  if (!OPEN_STATUSES.includes(o.status))
    throw new AppError("CONFLICT", "This order can't be cancelled now.");
  await cancel(o, { actor, who: "SELLER" }, reason.trim());
}

export async function confirmRefund(actor: Actor, ref: string, note: string) {
  const o = await sellerOrder(actor, ref);
  if (o.status !== "CANCELLED" || !o.paidAt)
    throw new AppError("CONFLICT", "There's no refund due on this order.");
  await prisma.$transaction(async (tx) => {
    await tx.marketOrder.update({
      where: { id: o.id },
      data: { status: "REFUNDED", flagged: null },
    });
    await logEvent(tx, o.id, "REFUNDED", actor.userId, note);
    await audit(tx, {
      actor,
      action: "market.order_refunded",
      entity: "MarketOrder",
      entityId: o.id,
      after: { note },
    });
  });
  await notify({
    phone: o.customerPhone,
    template: "market.refunded",
    vars: { ref: o.ref, shop: o.seller.displayName, amount: formatLe(o.totalLe) },
  });
}

// ---- Customer actions ----------------------------------------------------------------------------

async function customerOrder(user: MarketUser, ref: string) {
  const o = await prisma.marketOrder.findUnique({ where: { ref }, include: orderInclude });
  if (!o || o.customerId !== user.userId) throw notFound("Order");
  return o;
}

export async function customerCancelOrder(user: MarketUser, ref: string, reason: string) {
  const o = await customerOrder(user, ref);
  if (!["PENDING_PAYMENT", "PLACED", "PAID"].includes(o.status))
    throw new AppError(
      "CONFLICT",
      "The seller has started preparing this order. Call them to cancel.",
      "market.errors.tooLateToCancel",
    );
  await cancel(
    o,
    { actor: { userId: user.userId, role: user.role, orgId: null }, who: "CUSTOMER" },
    reason.trim() || "Cancelled by customer",
  );
}

export async function resendPickupCode(user: MarketUser, ref: string) {
  const o = await customerOrder(user, ref);
  if (!["PAID", "PLACED", "PREPARING", "READY"].includes(o.status))
    throw new AppError("CONFLICT", "There's no pickup code for this order yet.");
  const rl = await hitRateLimit(`market:code:${o.id}`, 3, 3600);
  if (!rl.allowed)
    throw new AppError(
      "RATE_LIMITED",
      "Too many requests. Try again later.",
      "auth.errors.rateLimited",
    );
  await issuePickupCode(o);
}

/** Mock payment mode only: lets the demo "pay" without TenkiPay. */
export async function simulatePayment(user: MarketUser, ref: string) {
  if (paymentMode() !== "mock") throw forbidden();
  const o = await customerOrder(user, ref);
  if (o.status !== "PENDING_PAYMENT") return;
  await markOrderPaid(o.id, "Simulated payment (demo)");
}

/** TenkiPay mode: ask TenkiPay for the checkout status when the webhook is late. */
export async function refreshOrderPayment(user: MarketUser, ref: string) {
  const o = await customerOrder(user, ref);
  if (o.status !== "PENDING_PAYMENT" && o.status !== "EXPIRED") return;
  if (!o.collectionId) return;
  const c = await prisma.collection.findUnique({
    where: { id: o.collectionId },
    include: { payeeAccount: true },
  });
  if (!c?.sessionId || c.appliedAt) return;
  const s = await tenkipayAdapter(c.payeeAccount).getCheckout?.(c.sessionId);
  if (s) {
    const { applyCollectionResult } = await import("../payments/collections");
    await applyCollectionResult({ ...s, sessionId: c.sessionId });
  }
}

// ---- Queries -------------------------------------------------------------------------------------

export async function listCustomerOrders(user: MarketUser) {
  await expireUnpaidLazily();
  return prisma.marketOrder.findMany({
    where: { customerId: user.userId },
    include: {
      items: {
        include: {
          product: { select: { photoCount: true, category: { select: { icon: true } } } },
        },
      },
      seller: { select: { displayName: true, slug: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function getCustomerOrder(user: MarketUser, ref: string) {
  await expireUnpaidLazily();
  const o = await customerOrder(user, ref);
  const collection = o.collectionId
    ? await prisma.collection.findUnique({
        where: { id: o.collectionId },
        select: { checkoutUrl: true, status: true },
      })
    : null;
  return { order: o, checkoutUrl: collection?.checkoutUrl ?? null };
}

export async function getCheckoutGroup(user: MarketUser, groupRef: string) {
  await expireUnpaidLazily();
  const orders = await prisma.marketOrder.findMany({
    where: { groupRef, customerId: user.userId },
    include: orderInclude,
    orderBy: { ref: "asc" },
  });
  if (!orders.length) throw notFound("Checkout");
  const collections = await prisma.collection.findMany({
    where: { id: { in: orders.map((o) => o.collectionId).filter((x): x is string => !!x) } },
    select: { id: true, checkoutUrl: true },
  });
  const urls = new Map(collections.map((c) => [c.id, c.checkoutUrl]));
  return orders.map((o) => ({
    order: o,
    checkoutUrl: o.collectionId ? (urls.get(o.collectionId) ?? null) : null,
  }));
}

export const SELLER_TABS = {
  new: ["PENDING_PAYMENT", "PLACED", "PAID"],
  preparing: ["PREPARING"],
  ready: ["READY"],
  done: ["COMPLETED"],
  cancelled: ["CANCELLED", "EXPIRED", "REFUNDED"],
} satisfies Record<string, OrderStatus[]>;
export type SellerTab = keyof typeof SELLER_TABS;

export async function listSellerOrders(actor: Actor, tab: SellerTab = "new") {
  if (!can(actor, "market.order.fulfil") || !actor.orgId) throw forbidden();
  await expireUnpaidLazily();
  const where = { seller: { orgId: actor.orgId } };
  const [orders, counts] = await Promise.all([
    prisma.marketOrder.findMany({
      where: { ...where, status: { in: SELLER_TABS[tab] } },
      include: { items: true },
      orderBy: { createdAt: tab === "done" || tab === "cancelled" ? "desc" : "asc" },
      take: 100,
    }),
    prisma.marketOrder.groupBy({ by: ["status"], where, _count: { _all: true } }),
  ]);
  const byStatus = new Map(counts.map((c) => [c.status, c._count._all]));
  const tabCounts = Object.fromEntries(
    Object.entries(SELLER_TABS).map(([k, st]) => [
      k,
      st.reduce((n, s) => n + (byStatus.get(s) ?? 0), 0),
    ]),
  ) as Record<SellerTab, number>;
  return { orders, tabCounts };
}

export async function getSellerOrder(actor: Actor, ref: string) {
  return sellerOrder(actor, ref);
}

export async function sellerOverview(actor: Actor) {
  if (!actor.orgId) throw forbidden();
  const shop = await prisma.marketSeller.findUnique({ where: { orgId: actor.orgId } });
  if (!shop) return null;
  await expireUnpaidLazily();
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const [waiting, toPrepare, lowStock, sales, products, refunds] = await Promise.all([
    prisma.marketOrder.count({ where: { sellerId: shop.id, status: { in: ["PAID", "PLACED"] } } }),
    prisma.marketOrder.count({
      where: { sellerId: shop.id, status: { in: ["PREPARING", "READY"] } },
    }),
    prisma.marketProduct.findMany({
      where: { sellerId: shop.id, status: "ACTIVE", stockQty: { lte: 5 } },
      select: { id: true, title: true, stockQty: true, unit: true },
      take: 5,
    }),
    prisma.marketOrder.aggregate({
      where: { sellerId: shop.id, status: "COMPLETED", completedAt: { gte: weekAgo } },
      _sum: { totalLe: true },
      _count: { _all: true },
    }),
    prisma.marketProduct.groupBy({
      by: ["status"],
      where: { sellerId: shop.id },
      _count: { _all: true },
    }),
    prisma.marketOrder.findMany({
      where: { sellerId: shop.id, flagged: { not: null } },
      select: { ref: true, flagged: true, totalLe: true },
      take: 10,
    }),
  ]);
  return {
    shop,
    waiting,
    toPrepare,
    lowStock,
    weekSalesLe: sales._sum.totalLe ?? new Prisma.Decimal(0),
    weekOrders: sales._count._all,
    activeProducts: products.find((p) => p.status === "ACTIVE")?._count._all ?? 0,
    refunds,
  };
}

// ---- Admin ---------------------------------------------------------------------------------------

const ADMIN_PAGE = 25;

export async function adminListOrders(
  actor: Actor,
  filters: {
    status?: string;
    flagged?: boolean;
    sellerId?: string;
    /** Days (Freetown = UTC), both included */
    from?: Date;
    to?: Date;
    page?: number;
  } = {},
) {
  if (!can(actor, "market.admin")) throw forbidden();
  const where: Prisma.MarketOrderWhereInput = {
    ...(filters.status ? { status: filters.status as OrderStatus } : {}),
    ...(filters.flagged ? { flagged: { not: null } } : {}),
    ...(filters.sellerId ? { sellerId: filters.sellerId } : {}),
    ...(filters.from || filters.to
      ? {
          createdAt: {
            ...(filters.from ? { gte: filters.from } : {}),
            ...(filters.to ? { lt: new Date(filters.to.getTime() + 86_400_000) } : {}),
          },
        }
      : {}),
  };
  const total = await prisma.marketOrder.count({ where });
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE));
  const page = Math.min(pages, Math.max(1, Math.trunc(filters.page ?? 1)));
  const [orders, flaggedCount, pendingShops] = await Promise.all([
    prisma.marketOrder.findMany({
      where,
      include: { seller: { select: { displayName: true } }, items: { select: { id: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * ADMIN_PAGE,
      take: ADMIN_PAGE,
    }),
    prisma.marketOrder.count({ where: { flagged: { not: null } } }),
    prisma.marketSeller.count({ where: { status: "PENDING" } }),
  ]);
  return { orders, total, page, pages, flaggedCount, pendingShops };
}

export async function adminCancelOrder(actor: Actor, ref: string, reason: string) {
  if (!can(actor, "market.admin")) throw forbidden();
  const o = await prisma.marketOrder.findUnique({ where: { ref }, include: orderInclude });
  if (!o) throw notFound("Order");
  if (!OPEN_STATUSES.includes(o.status))
    throw new AppError("CONFLICT", "This order can't be cancelled now.");
  await cancel(o, { actor, who: "ADMIN" }, reason.trim());
}
