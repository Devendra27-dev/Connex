// AC14: upload, auto-map, validate, dedupe, commit, error file, undo.
import path from "node:path";
import { test, expect, login, state } from "./fixtures";

test("import wizard: messy CSV → mapped, validated, imported, undone", async ({ page }) => {
  const s = state();
  await login(page, s.owner.email, s.owner.password);
  await page.goto("/app/leads/import");
  await page.getByTestId("import-file").setInputFiles(path.resolve("tests/fixtures/sample-leads.csv"));
  await expect(page.getByText("7 rows")).toBeVisible();
  await page.getByTestId("import-next-1").click();
  // auto-suggested mapping
  await expect(page.locator("#map-name")).toHaveValue("0");
  await expect(page.locator("#map-phone")).toHaveValue("1");
  await expect(page.locator("#map-budget")).toHaveValue("4");
  await page.getByTestId("import-next-2").click();
  const summary = page.getByTestId("import-summary");
  await expect(summary).toContainText("2 can't be imported");
  await expect(page.getByText("Missing name")).toBeVisible();
  await expect(summary).toContainText("4 new leads");
  await page.getByTestId("import-commit").click();
  await expect(page.getByTestId("import-done")).toContainText("4 created");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download error CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/import-errors/);
  await page.getByRole("link", { name: "View leads" }).click();
  await expect(page.getByText("4 leads")).toBeVisible();
  await expect(page.getByRole("link", { name: "Asha Kulkarni" })).toBeVisible();
  await page.goto("/app/leads/import");
  await page.getByRole("button", { name: "Undo import" }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Undo import" }).click();
  await expect(page.getByText("Removed 4 imported leads")).toBeVisible();
});
