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
  const go = page.getByRole("button", { name: "Continue", exact: true });
  await expect(go).toBeDisabled();
  await page.getByRole("checkbox", { name: /I have read the risks/ }).click();
  await go.click();
  // The code is there before any money moves.
  const code = (await page.getByText(/^PLG-[0-9A-F]{10}$/).textContent())!;
  await page.getByRole("link", { name: /Continue to FundSalone/ }).click();
  await page.waitForURL(new RegExp(`/fund/checkout/${code}`));
  await page.getByRole("button", { name: "Pay (demo)" }).click();
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await expect(page.getByText(code, { exact: true })).toBeVisible();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  await page.getByRole("link", { name: "Check my pledge" }).click();
  await expect(page.getByLabel("Your code")).toHaveValue(code);
  await page.getByLabel("Phone or email").fill("someone@example.com");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText(/No pledge fits this code/)).toBeVisible();
  await page.getByLabel("Phone or email").fill("backer@example.com");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("FundSalone (demo) received your money.")).toBeVisible();
  expect(page.url()).not.toContain("example.com");
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByText("Fully funded")).toBeVisible();
  // Also on a campaign that takes no more money.
  await expect(page.getByRole("link", { name: "Check my pledge" })).toBeVisible();
  await expect(page.getByText("Test Backer")).toHaveCount(0);

  await persona(page, /FundSalone/);
  await page.goto("/partner/pledges");
  await expect(page.getByText("Test Backer")).toBeVisible();
  await page.getByLabel("Code or payment reference").fill(code);
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`q=${code}`));
  await expect(page.getByText(`Payment: DEMO-${code}`)).toBeVisible();
  // A choice changes the table at once, and "Clear" empties the fields too.
  await page.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(page.getByLabel("Code or payment reference")).toHaveValue("");
  const campaign = page.getByLabel("Campaign", { exact: true });
  await campaign.selectOption({ label: title });
  await expect(page).toHaveURL(/campaign=/);
  await expect(page.getByRole("row")).toHaveCount(2); // the heads and the one pledge
  await page.getByLabel("Status", { exact: true }).selectOption({ label: "Refunded" });
  await expect(page.getByText("No pledges found.")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("row")).toHaveCount(2);
  await expect(page.getByLabel("Status", { exact: true })).toHaveValue("");
  await page.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(campaign).toHaveValue("");
  await expect(page.getByRole("row")).not.toHaveCount(2);
  await page.goto("/partner/repayments");
  await expect(page.getByRole("heading", { name: "Farmer repayments" })).toBeVisible();
  await page.goto("/partner");
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByText("Test Backer")).toHaveCount(0); // backers have their own page
  await page.getByLabel("Transfer reference").fill("TRX-1");
  await page.getByRole("button", { name: "Transfer done" }).click();
  await expect(page.getByText("Being lent").first()).toBeVisible();

  // Nothing to pay back until farmers repay. A loan from this campaign stands in for them.
  await expect(page.getByText(/^Farmers have not repaid anything yet/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Record payback to all" })).toBeDisabled();
  const campaignRow = await prisma.campaign.findFirstOrThrow({
    where: { title },
    include: { loanProduct: true },
  });
  const farmer = await prisma.farmer.findFirstOrThrow({
    where: { phone: { not: "+23277100001" } },
  });
  const loan = await prisma.loan.create({
    data: {
      ref: `LN-E2E-${Date.now()}`,
      farmerId: farmer.id,
      productId: campaignRow.loanProductId,
      lenderOrgId: campaignRow.loanProduct.lenderOrgId,
      status: "REPAYING",
      requestedLe: 500,
      approvedLe: 500,
      totalDueLe: 550,
      repaidLe: 250,
      season: "2027-MAIN",
      campaignId: campaignRow.id,
      appliedVia: "FARMER_APPLICATION",
    },
  });
  await page.reload();
  await expect(page.getByText(/You can pay back Le 250 now/)).toBeVisible();

  // The partner pays back: a total for everyone, then the rest to the one backer.
  await expect(page.getByText(/^Le 500 is not paid back yet/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Close campaign" })).toBeDisabled();
  await page.getByRole("button", { name: "Record payback to all" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Total paid (Le)").fill("200");
  await dialog.getByLabel("Payment reference").fill("PB-ALL");
  await dialog.getByRole("button", { name: "Show the shares" }).click();
  await expect(dialog.getByText(code)).toBeVisible();
  await dialog.getByRole("button", { name: "Save payback" }).click();
  await expect(page.getByText(/^Le 300 is not paid back yet/)).toBeVisible();
  await page.goto(`/partner/pledges?q=${code}`);
  await page.getByRole("button", { name: "Record payback", exact: true }).click();
  await dialog.getByLabel("Amount paid (Le)").fill("9999");
  await dialog.getByLabel("Payment reference").fill("PB-ONE");
  await dialog.getByRole("button", { name: "Save payback" }).click();
  await expect(dialog.getByRole("alert")).toContainText("is left to pay back here");
  await dialog.getByLabel("Amount paid (Le)").fill("300");
  await dialog.getByRole("button", { name: "Save payback" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Only Le 50 of it can be paid back now");
  await prisma.loan.update({ where: { id: loan.id }, data: { repaidLe: 550 } });
  await dialog.getByRole("button", { name: "Save payback" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("row").nth(1)).toContainText("Repaid");
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByText(/is not paid back yet/)).toHaveCount(0);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Close campaign" }).click();
  await expect(page.getByRole("button", { name: "Close campaign" })).toHaveCount(0);

  await page.context().clearCookies();
  await page.goto(`/fund/check?code=${code}`);
  await page.getByLabel("Phone or email").fill("backer@example.com");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText(/^You are fully paid back/)).toBeVisible();
  await expect(page.getByText("Le 500 of Le 500 paid back")).toBeVisible();

  // Something is wrong: report, answer, correct, solve.
  await page.getByRole("button", { name: "Report a problem" }).click();
  await page.getByLabel("What is wrong?").selectOption({ label: "An amount is wrong" });
  await page.getByLabel("Tell us what happened").fill("I got Le 200, not Le 300.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Being checked")).toBeVisible();
  await expect(page.getByRole("button", { name: "Report a problem" })).toHaveCount(0);

  await persona(page, /FundSalone/);
  await page.goto("/partner/problems");
  const report = page.getByRole("article").filter({ hasText: code });
  await report.getByRole("button", { name: "Answer", exact: true }).click();
  await dialog.getByLabel("What happened").fill("You are right, we typed it wrong.");
  await dialog.getByLabel(/^Payment reference/).fill("PB-ONE");
  await dialog.getByRole("button", { name: "Send answer" }).click();
  await expect(report.getByText("Partner answered")).toBeVisible();
  await report.getByRole("link", { name: code }).click();
  const payback = page.getByRole("listitem").filter({ hasText: "PB-ONE" });
  await payback.getByRole("button", { name: "Ask for a correction" }).click();
  await dialog.getByLabel("Right amount (Le)").fill("200");
  await dialog.getByLabel("Reason").fill("Typed 300 instead of 200");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(payback.getByText("Waiting", { exact: true })).toBeVisible();

  await persona(page, /Platform admin/);
  await page.goto("/admin/problems");
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("article")
    .filter({ hasText: "Typed 300 instead of 200" })
    .getByRole("button", { name: "Approve" })
    .click();
  await expect(page.getByText("Typed 300 instead of 200")).toHaveCount(0);
  await report.getByRole("button", { name: "Mark as solved" }).click();
  await dialog.getByLabel("What came out").fill("Corrected to Le 200.");
  await dialog.getByRole("button", { name: "Mark as solved" }).click();
  await expect(report).toHaveCount(0);

  await page.context().clearCookies();
  await page.goto(`/fund/check?code=${code}`);
  await page.getByLabel("Phone or email").fill("backer@example.com");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText("Le 400 of Le 500 paid back")).toBeVisible();
  await expect(page.getByText("Corrected. It said Le 300 first.")).toBeVisible();
  await expect(page.getByText("Corrected to Le 200.")).toBeVisible();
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
