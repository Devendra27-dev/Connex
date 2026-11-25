// AC16–AC19: rival entry rules, freshness/"Live" ban, price bands ≥3, quote with evidence + PDF + share link.
import { test, expect, login, state } from "./fixtures";
import { login as apiLogin } from "../integration/helpers";

test.describe.configure({ mode: "serial" });

test("add a rival listing: required fields, no personal-data fields, freshness stamp (AC16, AC17)", async ({ page }) => {
  const s = state();
  await login(page, s.owner.email, s.owner.password);
  await page.goto("/app/competitors");
  await expect(page.getByTestId("rival-stamp")).toContainText("entries");
  await page.getByTestId("add-rival").click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByLabel(/phone|seller|owner name|description|photo|url/i)).toHaveCount(0);
  await dlg.getByTestId("rival-save").click();
  await expect(dlg.getByText("Choose or add an agency")).toBeVisible();
  await expect(dlg.getByText("Choose or add a pocket")).toBeVisible();
  await dlg.getByLabel("Agency").selectOption("__new");
  await dlg.getByLabel("New agency name").fill("CityScape Properties");
  await dlg.getByLabel("Pocket (micro-location)").selectOption({ label: "College Road" });
  await dlg.getByLabel("BHK").selectOption("2");
  await dlg.locator("#rv-price").fill("62L");
  // future date is rejected
  const tomorrow = new Date(Date.now() + 2 * 86400e3).toISOString().slice(0, 10);
  await dlg.getByLabel("Date seen").fill(tomorrow);
  await dlg.getByTestId("rival-save").click();
  await expect(dlg.getByText("Date seen can't be in the future")).toBeVisible();
  await dlg.getByLabel("Date seen").fill(new Date().toISOString().slice(0, 10));
  await expect(dlg.getByLabel("Where did this come from?").locator("option", { hasText: "Portal (manual)" })).toHaveCount(0);
  await dlg.getByLabel("Source note (optional)").fill("Hoarding on College Road");
  await dlg.getByTestId("rival-save").click();
  await expect(page.getByText("Rival listing added")).toBeVisible();
  await expect(page.getByTestId("rival-table")).toContainText("CityScape Properties");
  await expect(page.getByTestId("rival-table")).toContainText("Own observation");
  await expect(page.locator("main")).not.toContainText(/\bLive\b/);
});

test("price bands appear only with ≥3 fresh entries (AC18)", async ({ page }) => {
  const s = state();
  const owner = await apiLogin(s.owner.email, s.owner.password);
  const { data: ag } = await owner.from("agencies").select("id").eq("org_id", s.orgId).eq("name", "CityScape Properties").single();
  const { data: loc } = await owner.from("locations").select("id").eq("org_id", s.orgId).eq("name", "College Road").single();
  const today = new Date().toISOString().slice(0, 10);
  const old = new Date(Date.now() - 40 * 86400e3).toISOString().slice(0, 10);
  const base = { org_id: s.orgId, agency_id: ag!.id, location_id: loc!.id, property_type: "apartment", bhk: "2", source_type: "partner", observed_at: today };
  await login(page, s.owner.email, s.owner.password);
  await owner.from("rival_listings").insert([{ ...base, price: 58_00_000_00 }, { ...base, price: 90_00_000_00, observed_at: old }]);
  await page.goto("/app/competitors?tab=bands");
  await expect(page.getByTestId("bands-table")).toContainText("Not enough data (2 of 3 needed)");
  await owner.from("rival_listings").insert({ ...base, price: 66_00_000_00 });
  await page.reload();
  await expect(page.getByTestId("bands-table")).toContainText("₹62 L"); // median of 58/62/66, stale 90 L excluded
  await page.getByText("Include 30–60 day old entries").click();
  await expect(page.getByTestId("bands-table")).toContainText("₹64 L"); // median of 58/62/66/90
});

test("quote with evidence: stats, save, PDF, share link, revoke (AC19)", async ({ page, browser }) => {
  const s = state();
  await login(page, s.owner.email, s.owner.password);
  await page.goto("/app/quote");
  await page.getByRole("button", { name: "College Road" }).click();
  await page.getByLabel("BHK").selectOption("2");
  await expect(page.getByTestId("quote-evidence").locator("tbody tr")).toHaveCount(3);
  await expect(page.getByTestId("quote-stats")).toContainText("₹58 L");
  await expect(page.getByTestId("quote-stats")).toContainText("₹62 L");
  await expect(page.getByTestId("quote-stats")).toContainText("₹66 L");
  await page.getByLabel("Include CityScape Properties College Road").first().uncheck();
  await page.getByLabel("Include CityScape Properties College Road").first().check();
  await page.locator("#q-quote").fill("65.1L");
  await expect(page.getByTestId("quote-delta")).toHaveText("5% above median");
  await page.getByTestId("quote-save").click();
  await expect(page.getByText("Quote saved")).toBeVisible();
  await expect(page).toHaveURL(/\/app\/quote\?id=/);

  const href = await page.getByTestId("quote-pdf").getAttribute("href");
  const pdf = await page.request.get(href!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).length).toBeGreaterThan(5000);
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");

  await page.getByTestId("share-create").click();
  await expect(page.getByTestId("share-card")).toContainText("/q/");
  const url = (await page.getByTestId("share-card").locator("p.break-all").innerText()).trim();
  const anon = await browser.newPage();
  await anon.goto(url);
  await expect(anon.getByText("Our quote")).toBeVisible();
  await expect(anon.getByText("₹65.1 L")).toBeVisible();
  await expect(anon.getByText(/not a valuation or guarantee/)).toBeVisible();
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("Share link revoked")).toBeVisible();
  const gone = await anon.request.get(url);
  expect(gone.status()).toBe(404);
  await anon.close();
});
