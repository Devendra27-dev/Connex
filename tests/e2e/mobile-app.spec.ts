// Mobile app smoke (Pixel 7 / iPhone 13 viewports): bottom bar, FAB quick-add, ≤3-tap logging, no horizontal scroll.
import { test, expect, login, state, randomMobile } from "./fixtures";

test("mobile: Today, FAB quick-add and three-tap logging", async ({ page }, info) => {
  test.skip(info.project.name === "desktop", "mobile only");
  const s = state();
  await login(page, s.owner.email, s.owner.password);
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Today" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const name = `Mobile ${info.project.name} ${Date.now().toString().slice(-4)}`;
  await page.getByTestId("fab-add-lead").click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Name").fill(name);
  await dlg.locator("#lf-phone").fill(randomMobile());
  await dlg.getByLabel("Source").selectOption({ label: "Walk-in" });
  await dlg.getByTestId("lead-save").click();
  await expect(page.getByText("Lead added")).toBeVisible();
  await page.goto("/app/leads?q=" + encodeURIComponent(name));
  await expect(page.getByTestId("leads-cards")).toBeVisible();
  await page.getByRole("link", { name, exact: true }).click();
  // sticky action bar → Log → outcome → save
  await page.getByTestId("log-button").last().click();
  await page.getByRole("dialog").getByRole("radio", { name: "No answer" }).click();
  await page.getByRole("dialog").getByTestId("outcome-save").click();
  await expect(page.getByText("Logged")).toBeVisible();
  const tapTargets = await page.locator("nav[aria-label='Main navigation'] a").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(Math.min(...tapTargets)).toBeGreaterThanOrEqual(44);
});
