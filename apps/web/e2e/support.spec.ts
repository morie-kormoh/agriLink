import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { prisma } from "./helpers";

/** Public pages (about, FAQs, contact), the chat with the AgriLink team, and one header and footer. */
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
  await expect(page.getByText("Hello from the co-op")).toBeVisible();
  await shot(page, "messages-phone");
  await page.context().clearCookies();
  await persona(page, /Hawa Conteh/);
  await page.goto("/messages");
  await expect(page).toHaveURL(/\/contact/);
});

const PAGES = ["/", "/about", "/faqs", "/contact", "/fund", "/market"];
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
      const header = await page.getByRole("link", { name: "AgriLink home page" }).boundingBox();
      const footer = await page
        .getByRole("contentinfo")
        .getByText("AgriLink Salone")
        .first()
        .boundingBox();
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      const bar = await page
        .getByRole("link", { name: "AgriLink home page" })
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
