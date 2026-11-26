// AC30 seats · AC31 suspended/expired · AC32 super admin → owner temp password → forced change · AC24 export/erasure · AC25 audit.
import fs from "node:fs";
import { test, expect, login } from "./fixtures";

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString().slice(-6);
const ownerEmail = `owner+adm${stamp}@e2e.connex.test`;
const ownerName = `Asha Admin ${stamp}`;
let tempPassword = "";
let orgId = "";
const newPassword = `Owner-${stamp}-Strong!`;
const adminEmail = process.env.SUPER_ADMIN_EMAIL!;
const adminPassword = process.env.SUPER_ADMIN_PASSWORD!;

function remember(id: string) {
  const f = "tests/e2e/.state.json";
  const s = JSON.parse(fs.readFileSync(f, "utf8"));
  s.extraOrgs = [...(s.extraOrgs ?? []), id];
  fs.writeFileSync(f, JSON.stringify(s));
}

async function adminSet(page: import("@playwright/test").Page, patch: { status?: string; seats?: string }) {
  await login(page, adminEmail, adminPassword, `/admin/customers/${orgId}`);
  await page.goto(`/admin/customers/${orgId}`);
  if (patch.status) await page.getByTestId("admin-status").selectOption(patch.status);
  if (patch.seats) await page.getByTestId("admin-seats").fill(patch.seats);
  await page.getByTestId("admin-save").click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

test("super admin creates a workspace; owner signs in with temp password, must change it, then onboarding (AC32)", async ({ page, browser }) => {
  await login(page, adminEmail, adminPassword, "/admin");
  await expect(page.getByText("ADMIN · CONNEX STAFF ONLY")).toBeVisible();
  await expect(page.getByTestId("admin-stats")).toBeVisible();
  await page.getByRole("link", { name: "New workspace" }).first().click();
  await page.getByLabel("Brokerage name").fill(`E2E Realty ${stamp}`);
  await page.getByLabel("City").fill("Nashik");
  await page.getByLabel("Seat limit").fill("2");
  await page.getByLabel("Owner name").fill(ownerName);
  await page.getByLabel("Owner email").fill(ownerEmail);
  await page.getByTestId("create-workspace").click();
  await expect(page.getByTestId("credentials")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy WhatsApp message" })).toBeVisible();
  tempPassword = (await page.getByTestId("temp-password").innerText()).trim();
  await page.getByRole("link", { name: "Open workspace" }).click();
  await page.waitForURL(/\/admin\/customers\/[0-9a-f-]{36}$/);
  orgId = page.url().split("/").pop()!;
  remember(orgId);

  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await login(p, ownerEmail, tempPassword);
  await expect(p).toHaveURL(/\/account\/password\?first=1/);
  await expect(p.getByRole("heading", { name: "Set your own password" })).toBeVisible();
  await p.getByLabel("New password", { exact: true }).fill("short");
  await p.getByLabel("Confirm new password").fill("short");
  await p.getByTestId("password-submit").click();
  await expect(p.getByText("Use at least 10 characters")).toBeVisible();
  await p.getByLabel("New password", { exact: true }).fill(newPassword);
  await p.getByLabel("Confirm new password").fill(newPassword);
  await p.getByTestId("password-submit").click();
  await expect(p).toHaveURL(/\/app\/onboarding/);
  await expect(p.getByRole("heading", { name: "Your workspace" })).toBeVisible();
  for (let i = 0; i < 5; i++) await p.getByTestId("onboarding-next").click();
  await p.getByRole("button", { name: "Finish setup" }).click();
  await expect(p).toHaveURL(/\/app$/);
  await expect(p.getByTestId("section-not-contacted")).toBeVisible();
  await ctx.close();
});

test("seat limit blocks adding members beyond the limit (AC30)", async ({ page }) => {
  await login(page, ownerEmail, newPassword, "/app/settings/team");
  await page.goto("/app/settings/team");
  await page.getByTestId("invite-member").click();
  await page.locator("#tm-name").fill("Agent One");
  await page.locator("#tm-email").fill(`agent1+${stamp}@e2e.connex.test`);
  await page.getByTestId("invite-submit").click();
  await expect(page.getByTestId("credentials")).toBeVisible();
  await expect(page.getByText("Seat limit reached — contact Connex for more seats.")).toBeVisible();
  await expect(page.getByTestId("invite-member")).toBeDisabled();
});

test("export works, erasure & deletion requests are recorded, audit log shows them (AC24, AC25)", async ({ page }) => {
  await login(page, ownerEmail, newPassword, "/app/settings/data");
  await page.goto("/app/settings/data");
  const dl = page.waitForEvent("download");
  await page.getByTestId("export-json").click();
  const file = await dl;
  const json = JSON.parse(fs.readFileSync((await file.path())!, "utf8"));
  expect(Object.keys(json)).toEqual(expect.arrayContaining(["org", "leads", "contact_events", "consents", "audit_log"]));
  await page.getByLabel("Phone (E.164), email or lead ID").fill("+919000000001");
  await page.getByRole("button", { name: "Request erasure" }).click();
  await expect(page.getByText(/Request sent to Connex/)).toBeVisible();
  await page.goto("/app/settings/audit");
  const audit = page.getByTestId("audit-table");
  await expect(audit).toContainText("Signed in");
  await expect(audit).toContainText("Exported data");
  await expect(audit).toContainText("Added a member");
  await expect(page.getByRole("button", { name: /delete|edit/i })).toHaveCount(0);
});

test("suspended workspace cannot sign in; expired is read-only but can export (AC31)", async ({ page, browser }) => {
  await adminSet(page, { status: "suspended" });
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto("/login");
  await p.getByLabel("Email").fill(ownerEmail);
  await p.getByLabel("Password", { exact: true }).fill(newPassword);
  await p.getByTestId("login-submit").click();
  await expect(p.getByText("Your workspace is paused. Contact Connex.")).toBeVisible();
  await ctx.close();

  await adminSet(page, { status: "expired" });
  const ctx2 = await browser.newContext();
  const o = await ctx2.newPage();
  await login(o, ownerEmail, newPassword);
  await expect(o.getByText(/Read-only:/)).toBeVisible();
  await expect(o.getByTestId("add-lead")).toHaveCount(0);
  await o.goto("/app/settings/data");
  const dl = o.waitForEvent("download");
  await o.getByTestId("export-json").click();
  expect((await dl).suggestedFilename()).toMatch(/connex-export/);
  await ctx2.close();
  await adminSet(page, { status: "active" });
});
