import { expect, test } from "@playwright/test";
import { prisma, signIn } from "./helpers";

/** The app can be installed, starts in the right place, and leaves no private pages on the phone. Needs a production build. */
test.afterAll(() => prisma.$disconnect());

test("Chrome finds nothing that stops it from being installed", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await context.newCDPSession(page);
  const { errors } = await cdp.send("Page.getAppManifest");
  expect(errors).toEqual([]);
  // Playwright's windows are private ones, where Chrome never installs apps: that is the only reason allowed.
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  expect(installabilityErrors.map((e) => e.errorId).filter((e) => e !== "in-incognito")).toEqual(
    [],
  );
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).status()).toBe(200);
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  expect((await page.request.get(apple!)).headers()["content-type"]).toBe("image/png");
});

test("the button uses the browser's offer, or shows the steps", async ({ page }) => {
  await page.goto("/login");
  const button = page.getByRole("button", { name: "Install app" });
  await button.waitFor();
  await page.evaluate(() => {
    const offer = Object.assign(new Event("beforeinstallprompt"), {
      prompt: async () => void (document.title = "asked"),
    });
    window.dispatchEvent(offer);
  });
  await button.click();
  await expect(page).toHaveTitle("asked");
  await button.click(); // the offer is used up
  await expect(page.getByRole("dialog")).toContainText("Add to Home screen");
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(button).toHaveCount(0);
});

test("starts in the person's portal; only agent pages stay on the phone", async ({
  page,
  context,
}) => {
  const kept = () =>
    page.evaluate(async () => {
      const paths: string[] = [];
      for (const name of await caches.keys())
        for (const r of await (await caches.open(name)).keys()) paths.push(new URL(r.url).pathname);
      return paths.filter((p) => !p.startsWith("/_next/") && !p.startsWith("/icons/")).sort();
    });
  await page.goto("/open");
  await expect(page).toHaveURL(/\/login/);

  await signIn(page, "+23276000002", "076000002");
  await page.waitForURL("**/coop");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto("/open");
  await expect(page).toHaveURL(/\/coop$/);
  await page.goto("/coop/payments");
  await expect.poll(kept).toEqual(["/offline"]);
  await context.setOffline(true);
  await page.goto("/open");
  await expect(page.getByRole("heading", { name: "You are offline" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Register a farmer" })).toHaveCount(0);
  await context.setOffline(false);

  await context.clearCookies();
  await signIn(page, "+23276000010", "076000010");
  await page.waitForURL("**/agent");
  await expect.poll(kept).toContain("/agent/farmers/new");
  await context.setOffline(true);
  await page.goto("/open");
  await expect(page).toHaveURL(/\/agent$/);
  await page.goto("/agent/farmers/new");
  await expect(page.getByLabel("Full name")).toBeVisible();
  await context.setOffline(false);
});
