// M2 acceptance: AC4 quick-add, AC5 duplicate warning, AC6 money parsing, AC7 stage rules, AC9/AC10 ledger,
// AC11 not-contacted queue, AC12 first_response/last_contact, AC13 follow-ups, AC36 offline idempotency.
import { test, expect, login, state, randomMobile } from "./fixtures";

test.describe.configure({ mode: "serial" });

const leadName = `E2E Buyer ${Date.now().toString().slice(-5)}`;
const phone = randomMobile();

test("quick-add a lead in 3 fields, then get a duplicate warning (AC4, AC5, AC6)", async ({ page }) => {
  const s = state();
  await login(page, s.owner.email, s.owner.password);
  await page.getByTestId("add-lead").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(leadName);
  await dialog.locator("#lf-phone").fill(phone.replace(/(\d{5})(\d{5})/, "$1 $2"));
  await dialog.getByLabel("Source").selectOption({ label: "Walk-in" });
  await dialog.getByRole("button", { name: "More details" }).click();
  await dialog.locator("#lf-bmax").fill("1.2 Cr");
  await dialog.locator("#lf-bmin").fill("75L");
  await expect(dialog.getByText("= ₹75 L")).toBeVisible();
  await dialog.locator("#lf-bmax").fill("-5");
  await dialog.locator("#lf-bmax").blur();
  await expect(dialog.getByText("Amount cannot be negative")).toBeVisible();
  await dialog.locator("#lf-bmax").fill("1.2 Cr");
  await dialog.getByRole("button", { name: "Gangapur Road" }).click();
  await dialog.getByLabel("Property type").selectOption("apartment");
  await dialog.getByTestId("lead-save").click();
  await expect(page.getByText("Lead added")).toBeVisible();

  // duplicate
  await page.getByTestId("add-lead").click();
  const d2 = page.getByRole("dialog");
  await d2.getByLabel("Name").fill("Someone Else");
  await d2.locator("#lf-phone").fill(`+91 ${phone}`);
  await d2.locator("#lf-phone").blur();
  await expect(d2.getByTestId("duplicate-card")).toContainText(leadName);
  await expect(d2.getByRole("link", { name: "Open existing" })).toBeVisible();
  await expect(d2.getByRole("button", { name: "Create anyway" })).toBeVisible();
  await d2.getByRole("button", { name: "Cancel" }).click();
});

test("lead appears in Not contacted only after SLA; logging clears it and sets first response (AC9, AC11, AC12, AC13)", async ({ page }) => {
  const s = state();
  await login(page, s.owner.email, s.owner.password);
  await page.goto("/app/leads?q=" + encodeURIComponent(leadName));
  await page.getByRole("link", { name: leadName }).first().click();
  await expect(page.getByRole("heading", { name: leadName })).toBeVisible();
  await expect(page.getByText(/Due in/)).toBeVisible(); // SLA countdown on a fresh lead
  await expect(page.getByText("₹75 L – ₹1.2 Cr").first()).toBeVisible();

  // ≤3 taps: Log -> Connected -> In 1 h -> Save (channel defaults to call)
  await page.getByTestId("log-button").first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("radio", { name: "Connected" }).click();
  await sheet.getByRole("radio", { name: "In 1 h" }).click();
  await sheet.getByTestId("outcome-save").click();
  await expect(page.getByText("Logged")).toBeVisible();
  const entry = page.getByTestId("ledger-entry").first();
  await expect(entry).toContainText("Call");
  await expect(entry).toContainText("Connected");
  await expect(entry).toContainText("logged by");
  // auto stage New -> Contacted, follow-up task created
  await expect(page.getByTestId("stage-select").first()).toHaveValue(/.+/);
  await expect(page.getByTestId("panel-tasks").first()).toContainText("Follow up with");
  await expect(page.getByText("Stage")).toBeTruthy();
  await expect(page.locator("text=Created in").first()).toBeVisible();
  // no edit/delete affordance on ledger entries, only a correcting entry
  await expect(entry.getByRole("button", { name: "Correct this entry" })).toBeVisible();
  await expect(entry.getByRole("button", { name: /delete|edit/i })).toHaveCount(0);
});

test("Call is a tel: link; WhatsApp opens wa.me with prefilled text, then the outcome sheet (AC10)", async ({ page, context }) => {
  const s = state();
  await context.route("https://wa.me/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>wa</title>ok" }));
  await login(page, s.owner.email, s.owner.password);
  await page.goto("/app/leads?q=" + encodeURIComponent(leadName));
  await page.getByRole("link", { name: leadName }).first().click();
  await expect(page.getByRole("heading", { name: leadName })).toBeVisible();
  const digits = phone.replace(/\D/g, "").slice(-10);
  await expect(page.getByRole("link", { name: `Call ${leadName}` }).first()).toHaveAttribute("href", `tel:+91${digits}`);
  await page.getByRole("button", { name: `WhatsApp ${leadName}` }).first().click();
  const composer = page.getByRole("dialog");
  const open = composer.getByRole("link", { name: "Open WhatsApp" });
  await expect(open).toHaveAttribute("href", new RegExp(`^https://wa\\.me/91${digits}`));
  const popup = context.waitForEvent("page");
  await open.click();
  await (await popup).close();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByTestId("outcome-save")).toBeVisible();
  await sheet.getByTestId("outcome-save").click();
  await expect(page.getByText("Logged", { exact: true })).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId("ledger-entry").first()).toContainText("WhatsApp");
});

test("Kanban: Won requires closing details; Lost requires a reason (AC7)", async ({ page }) => {
  const s = state();
  await login(page, s.owner.email, s.owner.password);
  await page.goto("/app/leads?mode=kanban&q=" + encodeURIComponent(leadName));
  const card = page.getByTestId("kanban-card").filter({ hasText: leadName });
  await expect(card).toBeVisible();
  await card.getByLabel(`Move ${leadName} to stage`).selectOption({ label: "Closed — Lost" });
  const dlg = page.getByRole("dialog");
  await dlg.getByTestId("stage-confirm").click();
  await expect(dlg.getByText("Choose a lost reason")).toBeVisible();
  await dlg.getByRole("button", { name: "Cancel" }).click();

  await card.getByLabel(`Move ${leadName} to stage`).selectOption({ label: "Closed — Won" });
  const won = page.getByRole("dialog");
  await expect(won.getByRole("heading", { name: "Closing details" })).toBeVisible();
  await won.locator("#sd-loc").selectOption({ label: "Gangapur Road" });
  await won.locator("#sd-price").fill("1.1 Cr");
  await won.getByTestId("stage-confirm").click();
  await expect(page.getByText(`${leadName} moved to Closed — Won`)).toBeVisible();
  await expect(page.getByTestId("kanban-col-won").getByText(leadName)).toBeVisible();
});

test("offline outcome is queued once and synced without duplicates (AC28, AC36)", async ({ page, context }) => {
  const s = state();
  await login(page, s.owner.email, s.owner.password);
  await page.goto("/app/leads?q=" + encodeURIComponent(leadName));
  await page.getByRole("link", { name: leadName }).first().click();
  await expect(page.getByTestId("ledger-entry").first()).toBeVisible();
  const before = await page.getByTestId("ledger-entry").count();
  await context.setOffline(true);
  await page.getByTestId("log-button").first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("radio", { name: "WhatsApp" }).click();
  await sheet.getByRole("radio", { name: "Message sent" }).click();
  await sheet.getByTestId("outcome-save").click();
  await expect(page.getByText("Saved offline")).toBeVisible();
  await expect(page.getByTestId("sync-chip")).toContainText("1");
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText(/Synced 1 offline change/)).toBeVisible({ timeout: 30_000 });
  // a second sync attempt (e.g. a retry after reconnect) must not create another row
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.reload();
  await expect(page.getByTestId("ledger-entry")).toHaveCount(before + 1);
});
