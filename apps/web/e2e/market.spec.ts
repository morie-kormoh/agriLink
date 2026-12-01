import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { prisma } from "./helpers";

/**
 * AgriLink Market (module 14) on the demo build: reset stocks the shops → a customer buys rice from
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
  await expect(page.getByRole("link", { name: "AgriLink home page" })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "AgriLink Market" })).toBeVisible();
  await shot(page, "12-dealer-market-desktop");
  await page.goto("/dealer/market/products");
  await shot(page, "13-dealer-products-desktop");
  await ctx.close();
});
