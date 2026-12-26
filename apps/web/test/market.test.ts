import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@agrilink/db";
import type { Actor } from "@agrilink/validation/permissions";
import { registerFarmer } from "@/server/farmers/service";
import type { MarketUser } from "@/server/market/actor";
import { addToCart, getCart, mergeGuestCart } from "@/server/market/cart";
import { getProduct, marketHome, searchProducts } from "@/server/market/catalogue";
import { placeOrders } from "@/server/market/checkout";
import {
  adminListOrders,
  advanceOrder,
  completeWithCode,
  customerCancelOrder,
  expireUnpaid,
  markOrderPaid,
  pickupCodeHash,
  simulatePayment,
} from "@/server/market/orders";
import {
  addProductPhoto,
  adminListProducts,
  createProduct,
  getPhoto,
  removeProductPhoto,
  setMainPhoto,
  setProductHidden,
  setProductStatus,
} from "@/server/market/products";
import {
  adminRemoveShopImage,
  getShopImage,
  removeShopImage,
  setShopImage,
} from "@/server/market/images";
import { saveShop, setSellerStatus } from "@/server/market/sellers";
import { addStockFromBatch, adjustStock, availableKgFromBatch } from "@/server/market/stock";
import { approveBatch, submitBatch } from "@/server/trade/batches";
import { recordPurchase } from "@/server/trade/purchases";
import { setPrice } from "@/server/trade/settings";
import { getAddress } from "@/server/market/address";
import { requestStockAlert } from "@/server/market/alerts";
import { addOrderItemToShop, resaleItems } from "@/server/market/resale";
import { smsOutbox } from "@/server/sms";
import {
  type Ref,
  addMember,
  ensureReference,
  farmerInput,
  makeOrgWithMember,
  nextPhone,
  resetDb,
} from "./helpers";

/** Module 14: SaloneFarm Market — shops, stock from batches, cart, checkout, payment, hand-over. */
let ref: Ref;
let admin: Actor;
beforeAll(async () => {
  ref = await ensureReference();
});
beforeEach(async () => {
  await resetDb();
  admin = (await makeOrgWithMember("PLATFORM", "SUPER_ADMIN")).actor;
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function category(slug: string) {
  return prisma.marketCategory.findUniqueOrThrow({ where: { slug } });
}

function shopInput(name: string) {
  return {
    displayName: name,
    districtId: ref.districtId,
    pickupAddress: "12 Lunsar Road, Makeni",
    pickupHours: "Mon–Sat 8–5",
    phone: nextPhone(),
    deliversTo: [ref.districtId],
    deliveryFeeLe: "50",
    acceptsCash: true,
  };
}

async function customer(): Promise<MarketUser> {
  const u = await prisma.user.create({ data: { phone: nextPhone(), name: "Hawa Conteh" } });
  return {
    userId: u.id,
    name: u.name,
    phone: u.phone,
    locale: "en",
    role: "CUSTOMER",
    orgId: null,
    orgName: null,
    canBuyForOrg: false,
  };
}

/** A co-op that bought 1,000 kg of rice from a farmer (paid in mock mode). */
async function coopWithRice() {
  const { org, actor: coopAdmin } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
  const { actor: checker } = await addMember(org.id, "COOP_ADMIN");
  const { actor: staff } = await addMember(org.id, "COOP_STAFF");
  const reg = await registerFarmer(staff, farmerInput(ref));
  await setPrice(coopAdmin, { cropId: ref.cropId, priceLe: "4.00" });
  const r = await recordPurchase(staff, {
    farmerId: reg.farmer.id,
    cropId: ref.cropId,
    quantity: 1000,
  });
  await submitBatch(staff, r.purchase.batchId);
  await approveBatch(checker, r.purchase.batchId);
  const shop = await saveShop(coopAdmin, shopInput("Bombali Rice Co-op"));
  await setSellerStatus(admin, shop.id, "ACTIVE");
  const product = await createProduct(coopAdmin, {
    categoryId: (await category("rice")).id,
    title: "Local parboiled rice",
    unit: "bag (50 kg)",
    priceLe: "400",
    minOrderQty: 1,
    stepQty: 1,
    cropId: ref.cropId,
  });
  return { org, coopAdmin, staff, shop, product, batchId: r.purchase.batchId };
}

async function dealerShop() {
  const { org, actor } = await makeOrgWithMember("AGRO_DEALER", "AGRO_DEALER");
  await prisma.agroDealer.create({
    data: {
      orgId: org.id,
      districtId: ref.districtId,
      payoutMsisdn: "+23276555100",
      payoutProvider: "ORANGE_MONEY",
      verified: true,
      verifiedAt: new Date(),
    },
  });
  const shop = await saveShop(actor, { ...shopInput("Makeni Agro Supplies"), deliversTo: [] });
  await setSellerStatus(admin, shop.id, "ACTIVE");
  const product = await createProduct(actor, {
    categoryId: (await category("fertiliser")).id,
    title: "NPK 15-15-15",
    unit: "bag (50 kg)",
    priceLe: "350",
  });
  await adjustStock(actor, { productId: product.id, type: "RESTOCK", qty: 10 });
  await setProductStatus(actor, product.id, "ACTIVE");
  return { org, actor, shop, product };
}

const key = () => `test-${crypto.randomUUID()}`;

describe("SaloneFarm Market (module 14)", () => {
  it("co-op stock comes only from paid batches, never more than was bought", async () => {
    const { staff, product, batchId } = await coopWithRice();
    expect(
      (await availableKgFromBatch(prisma, batchId, ref.cropId, null)).availableKg.toString(),
    ).toBe("1000");
    await addStockFromBatch(staff, { productId: product.id, batchId, qty: 15 }); // 750 kg
    await expect(
      addStockFromBatch(staff, { productId: product.id, batchId, qty: 6 }),
    ).rejects.toThrow(/only 250 kg left/);
    await addStockFromBatch(staff, { productId: product.id, batchId, qty: 5 });
    const p = await prisma.marketProduct.findUniqueOrThrow({ where: { id: product.id } });
    expect(p.stockQty.toString()).toBe("20");
    expect(p.sourceSummary).toMatchObject({ farmers: 1, districts: ["Bombali"] });
    // Co-ops can't invent stock.
    await expect(
      adjustStock(staff, { productId: product.id, type: "RESTOCK", qty: 5 }),
    ).rejects.toThrow(/purchase batches/);
  });

  it("co-ops can't list inputs; pending shops and drafts are hidden", async () => {
    const { coopAdmin, staff, product, batchId, shop } = await coopWithRice();
    await expect(
      createProduct(coopAdmin, {
        categoryId: (await category("fertiliser")).id,
        title: "Urea",
        unit: "bag",
        priceLe: "300",
      }),
    ).rejects.toThrow(/produce only/);
    await addStockFromBatch(staff, { productId: product.id, batchId, qty: 10 });
    expect((await searchProducts({ q: "rice" })).total).toBe(0); // still a draft
    await setProductStatus(coopAdmin, product.id, "ACTIVE");
    expect((await searchProducts({ q: "rays" })).total).toBe(1); // Krio search word
    // One bag of rice at Le 400.
    expect((await searchProducts({ minPrice: 400, maxPrice: 400 })).total).toBe(1);
    expect((await searchProducts({ maxPrice: 399 })).total).toBe(0);
    expect((await searchProducts({ inStock: true })).total).toBe(1);
    await setSellerStatus(admin, shop.id, "SUSPENDED", "Checking documents");
    expect((await searchProducts({ q: "rice" })).total).toBe(0);
  });

  it("checkout splits by seller, holds stock, pays, and completes with the pickup code", async () => {
    const coop = await coopWithRice();
    await addStockFromBatch(coop.staff, {
      productId: coop.product.id,
      batchId: coop.batchId,
      qty: 10,
    });
    await setProductStatus(coop.coopAdmin, coop.product.id, "ACTIVE");
    const dealer = await dealerShop();
    const buyer = await customer();

    // A visitor's cart is merged at sign-in.
    const guest = { guestToken: "guest-token-1234567890abcd" };
    await addToCart(guest, { productId: coop.product.id, qty: 4 });
    await mergeGuestCart(guest.guestToken, buyer.userId);
    await addToCart({ userId: buyer.userId }, { productId: dealer.product.id, qty: 2 });
    const cart = await getCart({ userId: buyer.userId });
    expect(cart.groups).toHaveLength(2);
    expect(cart.totalLe.toFixed(2)).toBe("2300.00");

    const k = key();
    const input = {
      idempotencyKey: k,
      customerName: "Hawa Conteh",
      customerPhone: buyer.phone,
      sellers: [
        {
          sellerId: coop.shop.id,
          fulfilment: "DELIVERY" as const,
          payMethod: "TENKIPAY" as const,
          deliveryDistrictId: ref.districtId,
          deliveryAddress: "5 Station Road, Makeni",
        },
        {
          sellerId: dealer.shop.id,
          fulfilment: "PICKUP" as const,
          payMethod: "CASH_ON_PICKUP" as const,
        },
      ],
    };
    const { groupRef } = await placeOrders(buyer, input);
    // Submitting twice gives the same orders.
    expect((await placeOrders(buyer, input)).groupRef).toBe(groupRef);

    const orders = await prisma.marketOrder.findMany({
      where: { groupRef },
      orderBy: { ref: "asc" },
    });
    expect(orders).toHaveLength(2);
    const rice = orders.find((o) => o.sellerId === coop.shop.id)!;
    const npk = orders.find((o) => o.sellerId === dealer.shop.id)!;
    expect(rice).toMatchObject({ status: "PENDING_PAYMENT", payMethod: "TENKIPAY" });
    expect(rice.totalLe.toFixed(2)).toBe("1650.00"); // 4 × 400 + 50 delivery
    expect(npk).toMatchObject({ status: "PLACED" });
    // "Most ordered" counts orders that went through, not ones still waiting for payment.
    expect((await marketHome()).popular.map((p) => p.id)).toEqual([dealer.product.id]);
    expect((await getProduct(coop.product.slug)).orders).toBe(0);
    expect((await getProduct(dealer.product.slug)).orders).toBe(1);
    const riceProduct = await prisma.marketProduct.findUniqueOrThrow({
      where: { id: coop.product.id },
    });
    expect([riceProduct.stockQty.toString(), riceProduct.heldQty.toString()]).toEqual(["6", "4"]);
    expect((await getCart({ userId: buyer.userId })).count).toBe(0);

    // Cash order: code sent at once.
    expect(
      smsOutbox().some(
        (m) => m.to === buyer.phone && m.body.includes(npk.ref) && /code is \d{6}/.test(m.body),
      ),
    ).toBe(true);

    // Pay (simulated in mock mode): code sent, seller told.
    await simulatePayment(buyer, rice.ref);
    const paid = await prisma.marketOrder.findUniqueOrThrow({ where: { id: rice.id } });
    expect(paid.status).toBe("PAID");
    const sms = smsOutbox().filter(
      (m) => m.to === buyer.phone && m.body.includes(`${rice.ref} confirmed`),
    );
    const code = /code is (\d{6})/.exec(sms.at(-1)!.body)![1]!;
    expect(paid.pickupCodeHash).toBe(pickupCodeHash(rice.id, code));

    await advanceOrder(coop.staff, rice.ref, "PREPARING");
    await advanceOrder(coop.staff, rice.ref, "READY");
    await expect(completeWithCode(coop.staff, rice.ref, { code: "000000" })).rejects.toThrow(
      /wrong/,
    );
    // Another seller can't touch it.
    await expect(completeWithCode(dealer.actor, rice.ref, { code })).rejects.toThrow(/not found/);
    await completeWithCode(coop.staff, rice.ref, { code });
    const done = await prisma.marketOrder.findUniqueOrThrow({ where: { id: rice.id } });
    expect(done.status).toBe("COMPLETED");
    const after = await prisma.marketProduct.findUniqueOrThrow({ where: { id: coop.product.id } });
    expect([after.stockQty.toString(), after.heldQty.toString()]).toEqual(["6", "0"]);
  });

  it("five wrong codes lock the order", async () => {
    const dealer = await dealerShop();
    const buyer = await customer();
    await addToCart({ userId: buyer.userId }, { productId: dealer.product.id, qty: 1 });
    const { groupRef } = await placeOrders(buyer, {
      idempotencyKey: key(),
      customerName: "Hawa",
      customerPhone: buyer.phone,
      sellers: [{ sellerId: dealer.shop.id, fulfilment: "PICKUP", payMethod: "CASH_ON_PICKUP" }],
    });
    const o = await prisma.marketOrder.findFirstOrThrow({ where: { groupRef } });
    for (let i = 0; i < 4; i++)
      await expect(completeWithCode(dealer.actor, o.ref, { code: "111111" })).rejects.toThrow(
        /wrong/,
      );
    await expect(completeWithCode(dealer.actor, o.ref, { code: "111111" })).rejects.toThrow(
      /locked/,
    );
    await expect(completeWithCode(dealer.actor, o.ref, { code: "222222" })).rejects.toThrow(
      /Too many/,
    );
  });

  it("two customers can't buy the last bag", async () => {
    const dealer = await dealerShop(); // 10 in stock
    const a = await customer();
    const b = await customer();
    await addToCart({ userId: a.userId }, { productId: dealer.product.id, qty: 10 });
    await addToCart({ userId: b.userId }, { productId: dealer.product.id, qty: 10 });
    const order = (u: MarketUser) =>
      placeOrders(u, {
        idempotencyKey: key(),
        customerName: "Xavier",
        customerPhone: u.phone,
        sellers: [{ sellerId: dealer.shop.id, fulfilment: "PICKUP", payMethod: "TENKIPAY" }],
      });
    const results = await Promise.allSettled([order(a), order(b)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const p = await prisma.marketProduct.findUniqueOrThrow({ where: { id: dealer.product.id } });
    expect([p.stockQty.toString(), p.heldQty.toString()]).toEqual(["0", "10"]);
  });

  it("unpaid orders expire and release stock; a late payment with stock gone is flagged for refund", async () => {
    const dealer = await dealerShop();
    const a = await customer();
    await addToCart({ userId: a.userId }, { productId: dealer.product.id, qty: 10 });
    const { groupRef } = await placeOrders(a, {
      idempotencyKey: key(),
      customerName: "Ade",
      customerPhone: a.phone,
      sellers: [{ sellerId: dealer.shop.id, fulfilment: "PICKUP", payMethod: "TENKIPAY" }],
    });
    const o = await prisma.marketOrder.findFirstOrThrow({ where: { groupRef } });
    expect((await expireUnpaid(new Date(Date.now() + 31 * 60_000))).expired).toBe(1);
    let p = await prisma.marketProduct.findUniqueOrThrow({ where: { id: dealer.product.id } });
    expect([p.stockQty.toString(), p.heldQty.toString()]).toEqual(["10", "0"]);

    // Someone else buys everything, then the first payment arrives.
    const b = await customer();
    await addToCart({ userId: b.userId }, { productId: dealer.product.id, qty: 10 });
    await placeOrders(b, {
      idempotencyKey: key(),
      customerName: "Bintu",
      customerPhone: b.phone,
      sellers: [{ sellerId: dealer.shop.id, fulfilment: "PICKUP", payMethod: "CASH_ON_PICKUP" }],
    });
    await markOrderPaid(o.id);
    const late = await prisma.marketOrder.findUniqueOrThrow({ where: { id: o.id } });
    expect(late.status).toBe("CANCELLED");
    expect(late.flagged).toMatch(/Refund due/);
    p = await prisma.marketProduct.findUniqueOrThrow({ where: { id: dealer.product.id } });
    expect(p.heldQty.toString()).toBe("10");
  });

  it("customers cancel before preparation; stock comes back", async () => {
    const dealer = await dealerShop();
    const a = await customer();
    await addToCart({ userId: a.userId }, { productId: dealer.product.id, qty: 3 });
    const { groupRef } = await placeOrders(a, {
      idempotencyKey: key(),
      customerName: "Ade",
      customerPhone: a.phone,
      sellers: [{ sellerId: dealer.shop.id, fulfilment: "PICKUP", payMethod: "CASH_ON_PICKUP" }],
    });
    const o = await prisma.marketOrder.findFirstOrThrow({ where: { groupRef } });
    await advanceOrder(dealer.actor, o.ref, "PREPARING");
    await expect(customerCancelOrder(a, o.ref, "Changed my mind")).rejects.toThrow(
      /started preparing/,
    );
    const b = await customer();
    await addToCart({ userId: b.userId }, { productId: dealer.product.id, qty: 2 });
    const g2 = await placeOrders(b, {
      idempotencyKey: key(),
      customerName: "Bintu",
      customerPhone: b.phone,
      sellers: [{ sellerId: dealer.shop.id, fulfilment: "PICKUP", payMethod: "CASH_ON_PICKUP" }],
    });
    const o2 = await prisma.marketOrder.findFirstOrThrow({ where: { groupRef: g2.groupRef } });
    await customerCancelOrder(b, o2.ref, "Changed my mind");
    const p = await prisma.marketProduct.findUniqueOrThrow({ where: { id: dealer.product.id } });
    expect([p.stockQty.toString(), p.heldQty.toString()]).toEqual(["7", "3"]);
  });
});

describe("SaloneFarm Market — back in stock, resale, address, admin (module 14)", () => {
  it("tells people once when a sold-out product is back", async () => {
    const dealer = await dealerShop();
    const buyer = await customer();
    await expect(requestStockAlert(buyer.userId, dealer.product.id)).rejects.toThrow(/in stock/);
    await adjustStock(dealer.actor, {
      productId: dealer.product.id,
      type: "ADJUST",
      qty: -10,
      note: "damaged",
    });
    await requestStockAlert(buyer.userId, dealer.product.id);
    await requestStockAlert(buyer.userId, dealer.product.id);
    const told = () =>
      smsOutbox().filter((m) => m.to === buyer.phone && m.body.includes("back in stock")).length;
    await setProductStatus(dealer.actor, dealer.product.id, "PAUSED");
    await adjustStock(dealer.actor, { productId: dealer.product.id, type: "RESTOCK", qty: 5 });
    expect(told()).toBe(0); // not on sale yet
    await setProductStatus(dealer.actor, dealer.product.id, "ACTIVE");
    expect(told()).toBe(1);
    await adjustStock(dealer.actor, { productId: dealer.product.id, type: "RESTOCK", qty: 5 });
    expect(told()).toBe(1);
  });

  it("a dealer sells produce from a completed co-op order once, with its origin", async () => {
    const coop = await coopWithRice();
    await addStockFromBatch(coop.staff, {
      productId: coop.product.id,
      batchId: coop.batchId,
      qty: 10,
    });
    await setProductStatus(coop.coopAdmin, coop.product.id, "ACTIVE");
    const dealer = await dealerShop();
    const u = await prisma.user.findUniqueOrThrow({ where: { id: dealer.actor.userId } });
    const shopper: MarketUser = {
      userId: u.id,
      name: u.name,
      phone: u.phone,
      locale: "en",
      role: "AGRO_DEALER",
      orgId: dealer.org.id,
      orgName: dealer.org.name,
      canBuyForOrg: true,
    };
    await addToCart({ userId: u.id }, { productId: coop.product.id, qty: 4 });
    const { groupRef } = await placeOrders(shopper, {
      idempotencyKey: key(),
      customerName: "Makeni Agro",
      customerPhone: u.phone,
      buyForOrg: true,
      sellers: [
        {
          sellerId: coop.shop.id,
          fulfilment: "DELIVERY",
          payMethod: "TENKIPAY",
          deliveryDistrictId: ref.districtId,
          deliveryAddress: "12 Lunsar Road, Makeni",
        },
      ],
    });
    // The first delivery address is remembered.
    expect(await getAddress(u.id)).toMatchObject({ address: "12 Lunsar Road, Makeni" });
    const order = await prisma.marketOrder.findFirstOrThrow({ where: { groupRef } });
    expect(await resaleItems(dealer.actor, order.ref)).toHaveLength(0);
    await simulatePayment(shopper, order.ref);
    const code = /code is (\d{6})/.exec(
      smsOutbox()
        .filter((m) => m.to === u.phone && m.body.includes("pickup code"))
        .at(-1)!.body,
    )![1]!;
    await completeWithCode(coop.staff, order.ref, { code });

    const [item] = await resaleItems(dealer.actor, order.ref);
    const add = () =>
      addOrderItemToShop(dealer.actor, { orderRef: order.ref, itemId: item!.id, priceLe: "450" });
    const results = await Promise.allSettled([add(), add()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const listing = await prisma.marketProduct.findFirstOrThrow({
      where: { sellerId: dealer.shop.id, kind: "PRODUCE" },
    });
    expect(listing).toMatchObject({ status: "DRAFT", sourceSummary: { farmers: 1 } });
    expect(listing.stockQty.toString()).toBe("4");
    // Another dealer can't use the order.
    const other = await dealerShop();
    expect(await resaleItems(other.actor, order.ref)).toHaveLength(0);
  });

  it("admin finds and hides listings, and filters orders by shop and day", async () => {
    const dealer = await dealerShop();
    const find = async (state: string) =>
      (await adminListProducts(admin, { q: "npk", state })).products.length;
    expect([await find("active"), await find("hidden")]).toEqual([1, 0]);
    await setProductHidden(admin, dealer.product.id, "Wrong photo");
    expect([await find("active"), await find("hidden")]).toEqual([0, 1]);
    await expect(adminListProducts(dealer.actor)).rejects.toThrow();
    await setProductHidden(admin, dealer.product.id, null);
    await setProductStatus(dealer.actor, dealer.product.id, "ACTIVE");
    const buyer = await customer();
    await addToCart({ userId: buyer.userId }, { productId: dealer.product.id, qty: 1 });
    await placeOrders(buyer, {
      idempotencyKey: key(),
      customerName: "Hawa Conteh",
      customerPhone: buyer.phone,
      sellers: [{ sellerId: dealer.shop.id, fulfilment: "PICKUP", payMethod: "CASH_ON_PICKUP" }],
    });
    const today = new Date(new Date().toISOString().slice(0, 10));
    const yesterday = new Date(today.getTime() - 86_400_000);
    const count = async (f: Parameters<typeof adminListOrders>[1]) =>
      (await adminListOrders(admin, f)).orders.length;
    expect(await count({ sellerId: dealer.shop.id, from: today, to: today })).toBe(1);
    expect(await count({ to: yesterday })).toBe(0);
    expect(await count({ sellerId: "someone-else" })).toBe(0);
  });
});

describe("pictures", () => {
  /** A tiny "JPEG": the right first bytes, then a mark to tell pictures apart. */
  const jpeg = (mark: number) =>
    `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, mark]).toString("base64")}`;
  const mark = (p: { data: Uint8Array } | null) => p?.data[3];

  it("sets, replaces and removes a shop's logo and cover", async () => {
    const { shop, coopAdmin, staff } = await coopWithRice();
    await setShopImage(coopAdmin, "LOGO", jpeg(1));
    await setShopImage(coopAdmin, "LOGO", jpeg(2));
    await setShopImage(coopAdmin, "COVER", jpeg(3));
    expect(mark(await getShopImage(shop.id, "LOGO"))).toBe(2);
    expect(mark(await getShopImage(shop.id, "COVER"))).toBe(3);

    // Only the shop's own admin can change them.
    const dealer = await dealerShop();
    await expect(setShopImage(staff, "LOGO", jpeg(4))).rejects.toThrow();
    await setShopImage(dealer.actor, "LOGO", jpeg(5));
    expect(mark(await getShopImage(shop.id, "LOGO"))).toBe(2);

    // Editing the shop's details keeps the pictures.
    await saveShop(coopAdmin, shopInput("New name"));
    await removeShopImage(coopAdmin, "LOGO");
    const after = await prisma.marketSeller.findUniqueOrThrow({ where: { id: shop.id } });
    expect(after.logoAt).toBeNull();
    expect(after.coverAt).not.toBeNull();
    expect(await getShopImage(shop.id, "LOGO")).toBeNull();

    await expect(adminRemoveShopImage(coopAdmin, shop.id, "COVER", "no")).rejects.toThrow();
    await adminRemoveShopImage(admin, shop.id, "COVER", "Not your shop");
    expect(await getShopImage(shop.id, "COVER")).toBeNull();
  });

  it("refuses files that are not pictures or are too large", async () => {
    const { actor } = await dealerShop();
    const png = (b: Buffer) => `data:image/png;base64,${b.toString("base64")}`;
    await expect(setShopImage(actor, "LOGO", png(Buffer.from("<script>")))).rejects.toThrow(/JPEG/);
    await expect(setShopImage(actor, "LOGO", "data:image/svg+xml;base64,PHN2Zz4=")).rejects.toThrow(
      /JPEG/,
    );
    const big = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(301 * 1024)]);
    await expect(setShopImage(actor, "COVER", png(big))).rejects.toThrow(/too large/);
  });

  it("puts a chosen product photo first", async () => {
    const { actor, product } = await dealerShop();
    for (const n of [1, 2, 3]) await addProductPhoto(actor, product.id, jpeg(n));
    await setMainPhoto(actor, product.id, 2);
    const order = async () =>
      Promise.all([0, 1, 2].map(async (i) => mark(await getPhoto(product.id, i))));
    expect(await order()).toEqual([3, 2, 1]);
    await setMainPhoto(actor, product.id, 9);
    await removeProductPhoto(actor, product.id, 0);
    expect(await order()).toEqual([2, 1, undefined]);
  });
});
