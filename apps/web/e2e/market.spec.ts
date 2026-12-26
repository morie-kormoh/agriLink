import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { prisma } from "./helpers";

/**
 * SaloneFarm Market (module 14) on the demo build: reset stocks the shops → a customer buys rice from
 * the co-op (mobile money, simulated) and fertiliser from the agro-dealer (cash) → the co-op hands
 * the rice over with the customer's pickup code.
 */
test.skip(process.env.E2E_DEMO !== "1", "Needs a server started with DEMO_MODE=true");
test.afterAll(() => prisma.$disconnect());

const SHOTS = process.env.E2E_SHOTS;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function persona(page: Page, name: RegExp) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test("customer buys from two shops; the co-op hands over with the pickup code", async ({
  page,
}) => {
  page.on("dialog", (d) => d.accept());
  await page.goto("/login");
  await page.getByRole("button", { name: "Reset demo" }).click();
  await expect(page.getByText(/Demo reset/)).toBeVisible({ timeout: 60_000 });

  // A visitor browses the market with its own header and tabs.
  await page.context().clearCookies();
  await page.goto("/market");
  await expect(page.getByRole("link", { name: "SaloneFarm home page" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Market menu" })).toBeVisible();
  await expect(page.getByText(/From 1 farmer in Bombali/).first()).toBeVisible();
  await shot(page, "01-market-home-mobile");

  // Search with the Krio word for rice.
  await page.getByLabel("Search the market").last().fill("rays");
  await page.getByLabel("Search the market").last().press("Enter");
  await expect(page.getByRole("heading", { name: /Results for “rays”/ })).toBeVisible();
  await page
    .getByRole("link", { name: /Bombali local rice/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: /Bombali local rice/ })).toBeVisible();
  await shot(page, "02-product-mobile");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to your cart")).toBeVisible();

  // Sign in as the demo customer: the guest cart comes along.
  await page.goto("/login");
  await page.getByRole("button", { name: /Hawa Conteh/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto("/market/c/fertiliser");
  await page.getByRole("link", { name: /NPK 15-15-15/ }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to your cart")).toBeVisible();

  await page.goto("/market/cart");
  await expect(page.getByText(/becomes 2 orders/)).toBeVisible();
  await shot(page, "03-cart-mobile");
  await page.getByRole("link", { name: "Checkout" }).click();
  await page.getByLabel("Your name").fill("Hawa Conteh");
  // Rice: mobile money (default). Fertiliser: cash on pickup.
  const npk = page.getByRole("region", { name: /Makeni Agro Inputs/ });
  await npk.getByText("Cash when you receive it").click();
  await shot(page, "04-checkout-mobile");
  await page.getByRole("button", { name: "Place 2 orders" }).click();
  await page.waitForURL(/\/market\/checkout\/CHK-/);
  await shot(page, "05-pay-mobile");
  await page.getByRole("button", { name: /Pay Le 900 \(demo\)/ }).click();
  await expect(page.getByText("Paid").first()).toBeVisible();

  const customer = await prisma.user.findUniqueOrThrow({ where: { phone: "+23276000060" } });
  const order = await prisma.marketOrder.findFirstOrThrow({
    where: { customerId: customer.id, status: "PAID" },
    orderBy: { createdAt: "desc" },
  });

  // The pickup code is in the demo phone's SMS log.
  await page.getByRole("button", { name: "Open demo phone (SMS)" }).click();
  const codeText = await page
    .getByText(new RegExp(`${order.ref} confirmed\\. Your pickup code is \\d{6}`))
    .first()
    .textContent();
  const code = /code is (\d{6})/.exec(codeText ?? "")![1]!;
  await page.keyboard.press("Escape");

  // Co-op staff: prepare, ready, hand over with the code.
  await persona(page, /Co-op staff/);
  await page.goto(`/coop/market/orders/${order.ref}`);
  await page.getByRole("button", { name: "Start preparing" }).click();
  await page.getByRole("button", { name: "Ready for pickup" }).click();
  await expect(page.getByText("Ready", { exact: true }).first()).toBeVisible();
  await page.getByRole("textbox").first().click();
  await page.keyboard.type(code);
  await shot(page, "06-seller-handover-mobile");
  await page.getByRole("button", { name: "Complete order" }).click();
  await expect
    .poll(
      async () => (await prisma.marketOrder.findUniqueOrThrow({ where: { id: order.id } })).status,
    )
    .toBe("COMPLETED");
});

test("desktop header and seller overview", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/market");
  await expect(page.getByRole("navigation", { name: "Market links" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Market menu" })).toBeHidden();
  await shot(page, "10-market-home-desktop");
  await page.goto("/market/c/rice");
  await shot(page, "11-category-desktop");
  await page.goto("/login");
  await page.getByRole("button", { name: /Makeni Agro Inputs/ }).click();
  await page.waitForURL(/\/dealer/);
  await page.goto("/dealer/market");
  await expect(page.getByRole("heading", { name: "SaloneFarm Market" })).toBeVisible();
  await shot(page, "12-dealer-market-desktop");
  await page.goto("/dealer/market/products");
  await shot(page, "13-dealer-products-desktop");
  await ctx.close();
});

test("filters, quick add and buy now", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/market/search");
  const products = page.getByRole("main").getByRole("article");
  await expect(products.first()).toBeVisible();
  const all = await products.count();

  // A filter applies at once, shows as a chip, and the chip takes it off again.
  await page.getByRole("radio", { name: "Agro-dealer" }).check();
  await expect(page).toHaveURL(/sellerKind=AGRO_DEALER/);
  await expect(page.getByRole("heading", { name: /Urea/ })).toBeVisible();
  await expect.poll(() => products.count()).toBeLessThan(all);
  await page.getByRole("link", { name: "Remove filter: Agro-dealer" }).click();
  await expect(page).toHaveURL(/\/market\/search$/);
  await expect(page.getByRole("radio", { name: "Any seller" })).toBeChecked();

  // A price range waits for the button; an old or broken link still opens.
  await page.getByLabel("Up to").fill("50");
  await page.getByRole("button", { name: "Show results" }).click();
  await expect(page).toHaveURL(/maxPrice=50/);
  await expect(page.getByRole("heading", { name: "Cutlass" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Urea/ })).toHaveCount(0);
  await page.goto("/market/search?sort=nonsense&page=abc&minPrice=");
  await expect.poll(() => products.count()).toBe(all);

  await page.getByRole("button", { name: "Put Cutlass in the cart" }).click();
  await expect(page.getByRole("link", { name: "Cart, 1 items" })).toBeVisible();
  await page.getByRole("link", { name: /^Urea/ }).click();
  await page.getByRole("button", { name: "Buy now" }).click();
  await page.waitForURL(/\/market\/cart/);
  await expect(page.getByRole("link", { name: "Urea (50 kg)" })).toBeVisible();
  await ctx.close();
});

test("the home page sells from the market; an admin hides a listing with a reason", async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto("/");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Fresh from the market" })).toBeVisible();
  await main
    .getByRole("button", { name: /^Put .* in the cart$/ })
    .first()
    .click();
  await expect(page.getByText("Added to your cart")).toBeVisible();
  await main.getByRole("link", { name: "Go to the market" }).click();
  await expect(page).toHaveURL(/\/market$/);
  await expect(page.getByRole("link", { name: "Cart, 1 items" })).toBeVisible();

  // The home header also fits a small phone when someone is signed in.
  await persona(page, /Platform admin/);
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "My workspace" })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/admin/market/products");
  await page.getByLabel("Product or shop").fill("Cutlass");
  await page.getByRole("button", { name: "Show results" }).click();
  await expect(page).toHaveURL(/q=Cutlass/);
  const row = page.getByRole("row", { name: /^Cutlass/ });
  await row.getByRole("button", { name: "Hide" }).click();
  const dialog = page.getByRole("dialog", { name: "Hide Cutlass?" });
  await expect(dialog.getByRole("button", { name: "Hide" })).toBeDisabled();
  await dialog.getByLabel("Reason").fill("Wrong photo");
  await shot(page, "14-admin-hide-dialog");
  await dialog.getByRole("button", { name: "Hide" }).click();
  await expect(row.getByText("Hidden: Wrong photo")).toBeVisible();
  await row.getByRole("button", { name: "Show again" }).click();
  await expect(row.getByRole("button", { name: "Hide" })).toBeVisible();
  await ctx.close();
});

test("a dealer adds a logo, a cover and product photos", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const picture = async (name: string, colour: string, width: number, height: number) => ({
    name,
    mimeType: "image/png",
    buffer: await (async () => {
      const p = await ctx.newPage();
      await p.setViewportSize({ width, height });
      await p.setContent(
        `<body style="margin:0;height:100vh;background:radial-gradient(circle,#fff 25%,${colour} 26%)">`,
      );
      const png = await p.screenshot();
      await p.close();
      return png;
    })(),
  });
  await persona(page, /Makeni Agro Inputs/);
  await page.goto("/dealer/market/setup");
  await page.getByLabel("Choose a logo").setInputFiles(await picture("l.png", "teal", 600, 500));
  await expect(page.getByRole("button", { name: "Change logo" })).toBeVisible();
  await page.getByLabel("Choose a cover").setInputFiles(await picture("c.png", "green", 1500, 700));
  await expect(page.getByRole("button", { name: "Change cover" })).toBeVisible();
  await shot(page, "15-shop-images-desktop");

  await page.goto("/dealer/market/products/new");
  await page.getByLabel("Product name").fill("Watering can (10 L)");
  await page.getByLabel(/^Price/).fill("60");
  await page
    .getByLabel("Choose photos")
    .setInputFiles([
      await picture("1.png", "orange", 800, 600),
      await picture("2.png", "purple", 600, 800),
    ]);
  await expect(page.getByRole("img", { name: "Photo 2" })).toBeVisible();
  await shot(page, "16-new-product-photos");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(/\/products\/(?!new)[^/]+$/);
  const product = await prisma.marketProduct.findFirstOrThrow({
    where: { title: "Watering can (10 L)" },
    include: { seller: true },
  });
  expect(product.photoCount).toBe(2);
  const first = () =>
    prisma.marketPhoto.findUnique({
      where: { productId_sort: { productId: product.id, sort: 0 } },
      select: { id: true },
    });
  const before = await first();
  await page.getByRole("button", { name: "Make photo 2 the main photo" }).click();
  await expect.poll(async () => (await first())?.id).not.toBe(before?.id);
  await shot(page, "17-product-photos");

  // Customers see both, and the pictures really load.
  await page.goto(`/market/s/${product.seller.slug}`);
  const loaded = page.locator('img[src*="/market/img/shop/"]');
  await expect(loaded).toHaveCount(2);
  await expect
    .poll(() => loaded.evaluateAll((l) => l.map((i) => (i as HTMLImageElement).naturalWidth)))
    .toEqual([1600, 400]);
  await shot(page, "18-shop-desktop");
  await page.setViewportSize({ width: 360, height: 700 });
  await shot(page, "19-shop-phone");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 1280, height: 900 });
  await persona(page, /Platform admin/);
  await page.goto(`/admin/market/sellers/${product.sellerId}`);
  await shot(page, "20-admin-shop");
  await page.getByRole("button", { name: "Remove cover" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove this cover?" });
  await dialog.getByLabel("Reason").fill("Not the shop");
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("button", { name: "Remove cover" })).toHaveCount(0);
  await ctx.close();
});
