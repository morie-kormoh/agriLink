import "server-only";
import { nextSequenceValue, Prisma, prisma } from "@agrilink/db";
import {
  checkoutSchema,
  formatLe,
  normalizeSlPhone,
  type CheckoutInput,
} from "@agrilink/validation";
import { can } from "@agrilink/validation/permissions";
import { audit } from "../audit";
import { env } from "../env";
import { AppError, forbidden } from "../errors";
import { notify } from "../notify/service";
import { listContexts } from "../auth/actor";
import { activeAccountFor, tenkipayAdapter } from "../payments/accounts";
import { paymentMode } from "../payments/adapters";
import { type MarketUser, marketActor } from "./actor";
import { checkQty, getCart } from "./cart";
import { CASH_HOLD_HOURS, PAY_HOLD_MINUTES, confirmCashOrder } from "./orders";

/**
 * Checkout (module 14 §7.6–7.8): the cart becomes one order per seller. Stock is held with a
 * conditional update so two people can't buy the last bag, and each TenkiPay order is paid into the
 * seller's own TenkiPay account (SaloneFarm never holds the money).
 */

/** Can this seller take TenkiPay right now? (mock mode: simulated payments are always available) */
export async function sellerPayOptions(sellerOrgId: string, acceptsCash: boolean) {
  const mode = paymentMode();
  const tenkipay = mode === "mock" ? true : !!(await activeAccountFor(prisma, sellerOrgId));
  return { tenkipay, cash: acceptsCash, simulated: mode === "mock" };
}

function ref(prefix: string, n: number) {
  return `${prefix}-${String(n).padStart(6, "0")}`;
}

export async function placeOrders(user: MarketUser, input: CheckoutInput) {
  if (!can(marketActor(user), "market.buy")) throw forbidden();
  const data = checkoutSchema.parse(input);
  const phone = normalizeSlPhone(data.customerPhone);
  if (!phone) throw new AppError("VALIDATION", "Enter a valid Sierra Leone mobile number.");

  // Same form submitted twice → same orders.
  const existing = await prisma.marketOrder.findFirst({
    where: { idempotencyKey: { startsWith: `${data.idempotencyKey}:` }, customerId: user.userId },
  });
  if (existing) return { groupRef: existing.groupRef, duplicate: true };

  let customerOrgId: string | null = null;
  if (data.buyForOrg) {
    const ctx = (await listContexts(user.userId)).find(
      (c) => c.role === "AGRO_DEALER" && c.orgId === user.orgId,
    );
    if (!ctx?.orgId) throw forbidden("You can only buy for an agro-dealer shop you work for.");
    customerOrgId = ctx.orgId;
  }

  const cart = await getCart({ userId: user.userId });
  if (!cart.groups.length)
    throw new AppError("VALIDATION", "Your cart is empty.", "market.errors.emptyCart");
  if (!cart.ready)
    throw new AppError(
      "CONFLICT",
      "Some items in your cart changed. Check your cart before paying.",
      "market.errors.cartChanged",
    );

  const choices = new Map(data.sellers.map((s) => [s.sellerId, s]));
  type Group = Awaited<ReturnType<typeof getCart>>["groups"][number];
  const plans: {
    group: Group;
    choice: CheckoutInput["sellers"][number];
    deliveryFeeLe: Prisma.Decimal;
  }[] = [];
  for (const g of cart.groups) {
    const choice = choices.get(g.seller.id);
    if (!choice)
      throw new AppError("VALIDATION", `Choose pickup or delivery for ${g.seller.displayName}.`);
    if (customerOrgId && g.seller.orgId === customerOrgId)
      throw new AppError("VALIDATION", "You can't buy from your own shop.");
    let deliveryFeeLe = new Prisma.Decimal(0);
    if (choice.fulfilment === "DELIVERY") {
      if (!choice.deliveryDistrictId || !g.seller.deliversTo.includes(choice.deliveryDistrictId))
        throw new AppError(
          "VALIDATION",
          `${g.seller.displayName} doesn't deliver to that district.`,
          "market.errors.noDelivery",
        );
      if (!choice.deliveryAddress?.trim())
        throw new AppError("VALIDATION", "Enter the delivery address.", "market.errors.address");
      deliveryFeeLe = g.seller.deliveryFeeLe ?? new Prisma.Decimal(0);
    }
    const pay = await sellerPayOptions(g.seller.orgId, g.seller.acceptsCash);
    if (choice.payMethod === "TENKIPAY" && !pay.tenkipay)
      throw new AppError(
        "VALIDATION",
        `${g.seller.displayName} can't take mobile money yet. Choose cash.`,
        "market.errors.noTenkiPay",
      );
    if (choice.payMethod === "CASH_ON_PICKUP" && !pay.cash)
      throw new AppError(
        "VALIDATION",
        `${g.seller.displayName} doesn't take cash. Choose mobile money.`,
        "market.errors.noCash",
      );
    for (const l of g.lines) checkQty(l.qty, l);
    plans.push({ group: g, choice, deliveryFeeLe });
  }

  const now = Date.now();
  const created = await prisma.$transaction(
    async (tx) => {
      const groupRef = ref("CHK", await nextSequenceValue(tx, "market_checkout"));
      const orders = [];
      for (const { group: g, choice, deliveryFeeLe } of plans) {
        const orderRef = ref("MKT", await nextSequenceValue(tx, "market_order"));
        const subtotal = g.lines.reduce((s, l) => s.plus(l.totalLe), new Prisma.Decimal(0));
        const cash = choice.payMethod === "CASH_ON_PICKUP";
        const order = await tx.marketOrder.create({
          data: {
            ref: orderRef,
            groupRef,
            sellerId: g.seller.id,
            customerId: user.userId,
            customerOrgId,
            customerName: data.customerName,
            customerPhone: phone,
            status: cash ? "PLACED" : "PENDING_PAYMENT",
            fulfilment: choice.fulfilment,
            deliveryDistrictId: choice.fulfilment === "DELIVERY" ? choice.deliveryDistrictId : null,
            deliveryAddress:
              choice.fulfilment === "DELIVERY" ? choice.deliveryAddress!.trim() : null,
            payMethod: choice.payMethod,
            subtotalLe: subtotal,
            deliveryFeeLe,
            totalLe: subtotal.plus(deliveryFeeLe),
            pickupCodeHash: "",
            holdExpiresAt: new Date(
              now + (cash ? CASH_HOLD_HOURS * 3600_000 : PAY_HOLD_MINUTES * 60_000),
            ),
            idempotencyKey: `${data.idempotencyKey}:${g.seller.id}`,
            items: {
              create: g.lines.map((l) => ({
                productId: l.productId,
                title: l.title,
                unit: l.unit,
                priceLe: l.priceLe,
                qty: l.qty,
                totalLe: l.totalLe,
              })),
            },
            events: {
              create: {
                status: cash ? "PLACED" : "PENDING_PAYMENT",
                byId: user.userId,
                note: cash ? "Cash on pickup" : "Waiting for mobile money",
              },
            },
          },
        });
        for (const l of g.lines) {
          // Hold: only if enough stock is still there right now.
          const n = await tx.$executeRaw`
            UPDATE "MarketProduct"
            SET "stockQty" = "stockQty" - ${l.qty}, "heldQty" = "heldQty" + ${l.qty}, "updatedAt" = now()
            WHERE "id" = ${l.productId} AND "status" = 'ACTIVE' AND "stockQty" >= ${l.qty}`;
          if (n !== 1)
            throw new AppError(
              "CONFLICT",
              `Someone just bought the last of “${l.title}”. Update your cart and try again.`,
              "market.errors.soldOut",
            );
          await tx.marketStockMove.create({
            data: {
              productId: l.productId,
              type: "HOLD",
              qty: l.qty.negated(),
              orderId: order.id,
              note: orderRef,
              byId: user.userId,
            },
          });
        }
        await audit(tx, {
          actor: marketActor(user),
          action: "market.order_placed",
          entity: "MarketOrder",
          entityId: order.id,
          after: {
            ref: orderRef,
            seller: g.seller.displayName,
            totalLe: order.totalLe.toFixed(2),
            payMethod: choice.payMethod,
          },
        });
        orders.push(order);
      }
      // Ordered items leave the cart.
      await tx.marketCartItem.deleteMany({
        where: {
          cart: { userId: user.userId },
          productId: { in: plans.flatMap((p) => p.group.lines.map((l) => l.productId)) },
        },
      });
      return { groupRef, orders };
    },
    { timeout: 20_000 },
  );

  // Remember the first delivery address, so the next checkout is quicker.
  const delivery = plans.find((p) => p.choice.fulfilment === "DELIVERY")?.choice;
  if (delivery)
    await prisma.marketAddress
      .createMany({
        data: [
          {
            userId: user.userId,
            districtId: delivery.deliveryDistrictId!,
            address: delivery.deliveryAddress!.trim(),
          },
        ],
        skipDuplicates: true,
      })
      .catch((e: Error) => console.error("[market] address not saved:", e.message));

  // After the commit: payment links and messages (network calls stay outside the transaction).
  for (const order of created.orders) {
    if (order.payMethod === "CASH_ON_PICKUP") {
      await confirmCashOrder(order.id);
    } else if (paymentMode() === "tenkipay") {
      await createOrderCheckout(order.id);
    }
  }
  return { groupRef: created.groupRef, duplicate: false };
}

/** TenkiPay Checkout session in the seller's account; the link also goes to the customer by SMS. */
export async function createOrderCheckout(orderId: string) {
  const order = await prisma.marketOrder.findUniqueOrThrow({
    where: { id: orderId },
    include: { seller: true },
  });
  const account = await activeAccountFor(prisma, order.seller.orgId);
  if (!account) return null;
  const colRef = ref("COL", await nextSequenceValue(prisma, "collection"));
  const idempotencyKey = `market:${order.ref}:${colRef}`;
  const collection = await prisma.collection.create({
    data: {
      ref: colRef,
      purpose: "MARKET_ORDER",
      targetId: order.id,
      payeeAccountId: account.id,
      amountLe: order.totalLe,
      idempotencyKey,
      context: { orderRef: order.ref },
      createdById: order.customerId,
    },
  });
  await prisma.marketOrder.update({
    where: { id: order.id },
    data: { collectionId: collection.id },
  });
  const base = env().APP_URL.replace(/\/$/, "");
  try {
    const session = await tenkipayAdapter(account).createCheckout({
      idempotencyKey,
      reference: idempotencyKey,
      amountLe: order.totalLe.toFixed(2),
      successUrl: `${base}/market/orders/${order.ref}?result=paid`,
      cancelUrl: `${base}/market/orders/${order.ref}?result=cancelled`,
    });
    const updated = await prisma.collection.update({
      where: { id: collection.id },
      data: {
        sessionId: session.sessionId || null,
        checkoutUrl: session.checkoutUrl || null,
        providerStatus: session.providerStatus ?? null,
      },
    });
    if (updated.checkoutUrl)
      await notify({
        phone: order.customerPhone,
        template: "market.pay",
        vars: {
          amount: formatLe(order.totalLe),
          ref: order.ref,
          url: updated.checkoutUrl,
          minutes: PAY_HOLD_MINUTES,
        },
      });
    return updated.checkoutUrl;
  } catch (e) {
    await prisma.collection.update({
      where: { id: collection.id },
      data: { status: "FAILED", lastError: (e as Error).message.slice(0, 300) },
    });
    return null;
  }
}

/** The customer asks for a new payment link (the first one failed or was lost). */
export async function retryOrderCheckout(user: MarketUser, orderRef: string) {
  const o = await prisma.marketOrder.findUnique({ where: { ref: orderRef } });
  if (!o || o.customerId !== user.userId) throw forbidden();
  if (o.status !== "PENDING_PAYMENT" || paymentMode() !== "tenkipay") return null;
  if (o.collectionId) {
    const c = await prisma.collection.findUnique({ where: { id: o.collectionId } });
    if (c && c.status !== "FAILED" && c.checkoutUrl) return c.checkoutUrl;
  }
  return createOrderCheckout(o.id);
}
