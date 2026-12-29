import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { prisma } from "./helpers";

/** Public pages (about, FAQs, contact), the chat with the SaloneFarm team, and one header and footer. */
test.skip(process.env.E2E_DEMO !== "1", "Needs a server started with DEMO_MODE=true");
test.use({ actionTimeout: 10_000 });
test.afterAll(() => prisma.$disconnect());

const SHOTS = process.env.E2E_SHOTS;
async function shot(page: Page, name: string, fullPage = true) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
}

async function persona(page: Page, name: RegExp) {
  await page.goto("/login");
  await page.getByRole("button", { name }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test("a visitor writes, the admin answers, the visitor reads it", async ({ page, browser }) => {
  await page.goto("/contact");
  await page.getByLabel("Your name").fill("Visitor Test");
  await page.getByLabel("Phone or email").fill("nonsense");
  await page.getByLabel("Message", { exact: true }).fill("How do I join?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Enter a phone number or an email address").first()).toBeVisible();
  await page.getByLabel("Phone or email").fill("076 321 654");
  await page.getByRole("button", { name: "Send" }).click();
  const conversation = page.getByRole("list", { name: "Conversation" });
  await expect(conversation.getByText("How do I join?")).toBeVisible();

  const other = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const admin = await other.newPage();
  // Another device does not see the visitor's conversation.
  await admin.goto("/contact");
  await expect(admin.getByText("How do I join?")).toHaveCount(0);
  await persona(admin, /Platform admin/);
  await admin.waitForURL(/\/admin/);

  // The bell opens a window under the header instead of leaving the page.
  const bell = admin.getByRole("button", { name: /^Messages, \d+ unread$/ });
  await bell.click();
  const panel = admin.getByRole("dialog", { name: "Messages" });
  await expect(panel.getByRole("listitem").first()).toContainText("New");
  await expect(admin).toHaveURL(/\/admin$/);
  await shot(admin, "bell-open", false);
  await panel.getByRole("button", { name: "Mark all as read" }).click();
  await expect(panel.getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
  await expect(panel.getByText("New", { exact: true })).toHaveCount(0);
  await admin.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await admin.getByRole("button", { name: "Messages", exact: true }).click();
  await panel.getByRole("link", { name: "See all messages" }).click();
  await expect(admin).toHaveURL(/\/notifications$/);
  await expect(panel).toHaveCount(0);
  await admin.setViewportSize({ width: 360, height: 700 });
  await admin.getByRole("button", { name: "Messages", exact: true }).click();
  await expect(panel).toBeInViewport({ ratio: 1 });
  await shot(admin, "bell-phone", false);
  await admin.keyboard.press("Escape");
  await admin.setViewportSize({ width: 1280, height: 800 });
  await admin.goto("/admin");

  await admin.getByRole("button", { name: "Messages and website" }).click();
  await admin.getByRole("link", { name: "Messages" }).first().click();
  await admin.getByRole("link", { name: /Visitor Test/ }).click();
  await admin.getByLabel("Message", { exact: true }).fill("Ask your nearest co-op.");
  await admin.getByRole("button", { name: "Send" }).click();
  await expect(admin.getByText("Ask your nearest co-op.")).toBeVisible();
  await shot(admin, "admin-chat");

  // Arrives on the open page without a reload, and is still there after one.
  await expect(conversation.getByText("Ask your nearest co-op.")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(conversation.getByText("Ask your nearest co-op.")).toBeVisible();
  await shot(page, "contact-chat-phone");
  await other.close();
});

test("the admin fills in contact details and a question; visitors see them", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await persona(page, /Platform admin/);
  await page.waitForURL(/\/admin/);
  await page.goto("/admin/site");
  await page.getByLabel("Email", { exact: true }).fill("help@example.com");
  await page.getByRole("button", { name: "Save contact details" }).click();
  await expect(page.getByText("Saved").first()).toBeVisible();
  await page.getByRole("button", { name: "New question" }).click();
  await page.getByLabel("Question (English)").first().fill("Is this a test?");
  await page.getByLabel("Answer (English)").first().fill("Yes, it is.");
  await page.getByRole("button", { name: "Save question" }).first().click();
  await expect(page.getByText("Is this a test?")).toBeVisible();
  await shot(page, "admin-site");

  const other = await browser.newContext();
  const visitor = await other.newPage();
  await visitor.goto("/faqs");
  await visitor.getByText("Is this a test?").click();
  await expect(visitor.getByText("Yes, it is.")).toBeVisible();
  await expect(
    visitor.getByRole("contentinfo").getByRole("link", { name: "help@example.com" }),
  ).toBeVisible();
  await other.close();
});

test("staff write from their workspace; shoppers and visitors are sent to the right page", async ({
  page,
}) => {
  await page.goto("/messages");
  await expect(page).toHaveURL(/\/login\?next=/);
  await persona(page, /Co-op manager/);
  await page.goto("/messages");
  await expect(page.getByRole("heading", { name: "Messages" })).toBeVisible();
  await page.getByLabel("Message", { exact: true }).fill("Hello from the co-op");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(
    page.getByRole("list", { name: "Conversation" }).getByText("Hello from the co-op"),
  ).toBeVisible();
  await shot(page, "messages-phone");
  await page.context().clearCookies();
  await persona(page, /Hawa Conteh/);
  await page.goto("/messages");
  await expect(page).toHaveURL(/\/contact/);
});

test("the home page leads to the market, services, how it works and our vision", async ({
  page,
}) => {
  await page.goto("/");
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Go to the market" })).toHaveAttribute(
    "href",
    "/market",
  );
  // The home page sends people to the market itself, not to single categories.
  await expect(main.locator('a[href^="/market/c/"]')).toHaveCount(0);
  await expect(main.getByRole("heading", { name: "Our vision" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Our mission" })).toBeVisible();

  await main.getByRole("link", { name: "See all services in detail" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Services" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("article")).toHaveCount(9);

  await page.goto("/how-it-works");
  await expect(page.getByRole("heading", { level: 1, name: "How it works" })).toBeVisible();
  await expect(page.getByRole("main").getByText("Le 2,470").first()).toBeVisible();
});

const PAGES = [
  "/",
  "/services",
  "/how-it-works",
  "/about",
  "/faqs",
  "/contact",
  "/fund",
  "/market",
];
for (const [name, width] of [
  ["desktop", 1280],
  ["phone", 390],
  ["small phone", 360],
] as const) {
  test(`header and footer line up on every public page (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const seen: Record<string, unknown> = {};
    for (const path of PAGES) {
      await page.goto(path);
      const header = await page.getByRole("link", { name: "SaloneFarm home page" }).boundingBox();
      const footer = await page
        .getByRole("contentinfo")
        .getByText("SaloneFarm")
        .first()
        .boundingBox();
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      const bar = await page
        .getByRole("link", { name: "SaloneFarm home page" })
        .evaluate((a) => a.parentElement!.getBoundingClientRect().height);
      seen[path] = { headerX: header!.x, footerX: footer!.x, wide, bar };
      await shot(page, `${name.replace(" ", "-")}${path.replace("/", "-")}`);
    }
    const expected = { ...(seen["/"] as object), wide: false };
    expect(seen).toEqual(Object.fromEntries(PAGES.map((p) => [p, expected])));
    expect((seen["/"] as { headerX: number; footerX: number }).headerX).toBe(
      (seen["/"] as { footerX: number }).footerX,
    );
  });
}

test("the sidebar groups pages by feature", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1300 });
  await persona(page, /Platform admin/);
  const group = (name: string) => page.getByRole("group", { name, exact: true });
  const heading = (name: string) => page.getByRole("button", { name, exact: true });
  const crowdfunding = group("Crowdfunding");
  // A long menu starts closed; a heading opens its group.
  await expect(heading("Crowdfunding")).toHaveAttribute("aria-expanded", "false");
  await expect(crowdfunding.getByRole("link")).toHaveCount(0);
  await shot(page, "nav-admin", false);
  await heading("Crowdfunding").click();
  await expect(crowdfunding.getByRole("link")).toHaveText([
    "Campaigns",
    "Pledges",
    "Problems",
    "Farmer repayments",
  ]);
  // Remembered after a reload; closing works too.
  await page.reload();
  await expect(crowdfunding.getByRole("link")).toHaveCount(4);
  await heading("Crowdfunding").click();
  await expect(crowdfunding.getByRole("link")).toHaveCount(0);
  // The group of the current page is open, also when it was closed before.
  await page.goto("/admin/pledges");
  await expect(crowdfunding.getByRole("link", { name: "Pledges" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(group("Money").getByRole("link")).toHaveCount(0);
  await shot(page, "nav-admin-open", false);
  // Same groups in the menu on phones.
  await page.setViewportSize({ width: 360, height: 700 });
  await page.getByRole("button", { name: "Open menu" }).click();
  await heading("Money").click();
  await shot(page, "nav-phone", false);
  await group("Money").getByRole("link", { name: "Payments" }).click();
  await expect(page).toHaveURL(/\/admin\/payments$/);
  await page.setViewportSize({ width: 1280, height: 1300 });
  for (const [name, label, open] of [
    [/Co-op manager/, "Trade", "false"],
    [/Aminata Sesay/, "My farm", "true"],
    [/Rokel Community Bank/, "Loans and savings", "false"],
    [/Makeni Agro Inputs/, "Vouchers", "true"],
  ] as const) {
    await page.context().clearCookies();
    await persona(page, name);
    // Short menus fit on the screen and start open.
    await expect(heading(label)).toHaveAttribute("aria-expanded", open);
    await expect(group("Help")).toBeVisible();
  }
});
