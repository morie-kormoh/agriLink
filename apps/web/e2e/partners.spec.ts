import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { prisma } from "./helpers";

/**
 * Module 12 through the real UI with the demo personas (needs seed + seed:demo and E2E_DEMO=1):
 * a farmer buys cover and adds cover to a loan → the insurer's reading pays farmers → a co-op's
 * campaign goes live when partner and lender agree → a backer pledges → reset cleans up.
 */
test.skip(process.env.E2E_DEMO !== "1", "Needs a server started with DEMO_MODE=true");
test.afterAll(() => prisma.$disconnect());
test.describe.configure({ mode: "serial" });

async function persona(page: Page, name: RegExp) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
async function pin(page: Page) {
  await page.getByLabel("Your PIN").fill("2580");
  await page.getByRole("button", { name: "Confirm with PIN" }).click();
}
async function reset(page: Page) {
  page.on("dialog", (d) => d.accept());
  await page.goto("/login");
  await page.getByRole("button", { name: "Reset demo" }).click();
  await expect(page.getByText(/Demo reset — Aminata's score/)).toBeVisible({ timeout: 60_000 });
}
const monthsAgo = (n: number) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1)).toISOString().slice(0, 7);
};

test("farmer buys cover, and adds cover to a loan only by choice", async ({ page }) => {
  await reset(page);
  await persona(page, /Aminata Sesay/);
  await page.goto("/farmer/insurance");
  await expect(page.getByText(/Nobody inspects your farm/).first()).toBeVisible();
  await page.getByRole("button", { name: /Get insured for Le 120/ }).click();
  await pin(page);
  await expect(page.getByText("Waiting for payment")).toBeVisible();
  await expect(page.getByText(/Le 0 of Le 120 paid/)).toBeVisible();

  await page.goto("/farmer/loans");
  await page.getByLabel("Amount (Le)").fill("500");
  await page.getByRole("button", { name: "Read the terms" }).click();
  const cover = page.getByRole("checkbox", { name: /Loan Rain Cover/ });
  await expect(cover).not.toBeChecked();
  await cover.click();
  await expect(page.getByText(/adds it to your loan/)).toBeVisible();
  await pin(page);
  await expect(page.getByText(/Insurance: Loan Rain Cover, premium Le 40/)).toBeVisible();
});

test("insurer checks a reading, then pays farmers", async ({ page }) => {
  await persona(page, /Salone Demo Insurance/);
  await page.goto("/insurer/readings");
  await page.getByLabel("Product").selectOption({ label: "Rice Rain Cover (running)" });
  await page
    .getByLabel(/Or type/)
    .fill(`Bombali, ${monthsAgo(1)}, 40\nKenema, ${monthsAgo(1)}, 40`);
  await page.getByRole("button", { name: "Check the result" }).click();
  await expect(page.getByText(/is not sold in Kenema/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save and pay" })).toHaveCount(0);
  await page.getByLabel(/Or type/).fill(`Bombali, ${monthsAgo(1)}, 40`);
  await page.getByRole("button", { name: "Check the result" }).click();
  await expect(page.getByText(/This sends Le 6,000 from your account/)).toBeVisible();
  await page.getByRole("button", { name: "Save and pay" }).click();
  await expect(page.getByText("1 readings saved, 4 payouts")).toBeVisible();
  await page.goto("/insurer");
  await expect(page.getByText("Paid out").first()).toBeVisible();
  await page.goto("/insurer/policies");
  await expect(page.getByText("Premiums compared with the ledger: all match.")).toBeVisible();
  const csv = await page.request.get("/api/insurance/policies.csv");
  expect(await csv.text()).toContain("POL-000001");
});

test("campaign goes live after two approvals and takes a pledge", async ({ page }) => {
  await persona(page, /Co-op manager/);
  await page.goto("/coop/campaigns/new");
  const title = `Groundnut seed ${Date.now()}`;
  await page.getByLabel("Title").fill(title);
  await page
    .getByLabel(/^Story/)
    .fill("Our members need groundnut seed before the rains. ".repeat(3));
  await page.getByLabel("Target (Le)").fill("500");
  await page.getByLabel("Crowdfunding partner").selectOption({ label: "FundSalone (demo)" });
  await page.getByLabel("Loan it pays for").selectOption({ index: 1 });
  const closes = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Closes (last day)").fill(closes);
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(/\/coop\/campaigns\/(?!new)/);
  await page.getByRole("button", { name: "Send for approval" }).click();
  await expect(page.getByText(/Waiting for: FundSalone/)).toBeVisible();

  for (const [who, path] of [
    [/FundSalone/, "/partner"],
    [/Rokel Community Bank/, "/lender/campaigns"],
  ] as const) {
    await persona(page, who);
    await page.goto(path);
    await page.getByRole("link", { name: title }).click();
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  }

  await page.context().clearCookies();
  await page.goto("/fund");
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { name: "Read this first" })).toBeVisible();
  await page.getByLabel("Amount (Le)").fill("500");
  await page.getByLabel("Your name").fill("Test Backer");
  await page.getByLabel("Phone or email").fill("backer@example.com");
  const go = page.getByRole("button", { name: /Continue to FundSalone/ });
  await expect(go).toBeDisabled();
  await page.getByRole("checkbox", { name: /I have read the risks/ }).click();
  await go.click();
  await page.waitForURL(/\/fund\/checkout\//);
  await page.getByRole("button", { name: "Pay (demo)" }).click();
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await page.getByRole("link", { name: "Back to the campaign" }).click();
  await expect(page.getByText("Fully funded")).toBeVisible();
  await expect(page.getByText("Test Backer")).toHaveCount(0);

  await persona(page, /FundSalone/);
  await page.goto("/partner/pledges");
  await expect(page.getByText("Test Backer")).toBeVisible();
  await page.goto("/partner/repayments");
  await expect(page.getByRole("heading", { name: "Farmer repayments" })).toBeVisible();
  await page.goto("/partner");
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByText("Test Backer")).toHaveCount(0); // backers have their own page
  await page.getByLabel("Transfer reference").fill("TRX-1");
  await page.getByRole("button", { name: "Transfer done" }).click();
  await expect(page.getByText("Being lent").first()).toBeVisible();
});

test("analytics: totals for the programme, own numbers for a co-op", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 }); // the sidebar
  await persona(page, /Agriculture Office/);
  await expect(page).toHaveURL(/\/programme/);
  await page.getByRole("link", { name: "Farmers", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Farmers by district" })).toBeVisible();
  await page.getByRole("button", { name: "Show as table" }).first().click();
  await expect(page.getByRole("table").first()).toBeVisible();
  const csv = await page.request.get("/api/analytics/export.csv?module=farmers");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("Farmers by district");
  expect((await page.request.get("/api/campaigns/pledges.csv")).ok()).toBe(false);

  await persona(page, /Co-op manager/);
  for (const [link, url] of [
    ["Analytics", /\/coop\/analytics/],
    ["Pledges", /\/coop\/pledges/],
    ["Farmer repayments", /\/coop\/repayments/],
  ] as const) {
    // A long menu starts with its groups closed; the group of the current page is open.
    if (link === "Pledges") {
      await page.getByRole("button", { name: "Crowdfunding", exact: true }).click();
    }
    await page.getByRole("link", { name: link, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("heading", { name: link, exact: true })).toBeVisible();
  }
  await expect(page.getByText("example.com")).toHaveCount(0);
});

test("reset removes the farmer's insurance", async ({ page }) => {
  await reset(page);
  const farmer = await prisma.farmer.findFirstOrThrow({ where: { phone: "+23277100001" } });
  expect(await prisma.policy.count({ where: { farmerId: farmer.id } })).toBe(0);
});
