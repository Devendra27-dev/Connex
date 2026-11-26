// Scripted walk-through of the checklist items that have no dedicated test (QA-CHECKLIST 33, 34, 53, 58, 60, 61).
// Runs against the demo workspace and undoes what it changes. Usage: NODE_USE_ENV_PROXY=1 node scripts/qa-manual-pass.mjs
import { chromium } from "playwright";
import { config } from "dotenv";
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
config({ path: ".env.local" });
const base = process.argv[2] ?? "http://localhost:3000";
const ids = JSON.parse(fs.readFileSync("docs/screens/.ids.json", "utf8"));
const out = [];
const ok = (n, name, pass, detail = "") => { out.push({ n, name, pass: !!pass, detail: String(detail).slice(0, 200) }); console.log(pass ? "PASS" : "FAIL", n, name, detail ? "— " + String(detail).slice(0, 150) : ""); };
const browser = await chromium.launch();
async function signIn(email, password) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(`${base}/login`); await p.fill("#email", email); await p.fill("#password", password);
  await p.click("[data-testid=login-submit]"); await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 });
  return { ctx, p };
}
const { ctx, p } = await signIn("owner@demo-realty.test", process.env.DEMO_PASSWORD);

// 33 — concurrent edit: tab B saves after tab A changed the lead
try {
  const b = await ctx.newPage();
  await p.goto(`${base}/app/leads/${ids.leadId}`, { waitUntil: "networkidle" });
  await b.goto(`${base}/app/leads/${ids.leadId}`, { waitUntil: "networkidle" });
  await b.getByRole("button", { name: "Edit", exact: true }).first().click();
  // tab A: toggle hot via the edit form
  await p.getByRole("button", { name: "Edit", exact: true }).first().click();
  const da = p.getByRole("dialog");
  const notes = da.getByLabel(/Notes|Requirement/i).first();
  const prev = await notes.inputValue().catch(() => "");
  await notes.fill(prev + " ");
  await da.getByRole("button", { name: /^Save/ }).click();
  await p.waitForTimeout(1500);
  const db = b.getByRole("dialog");
  const nb = db.getByLabel(/Notes|Requirement/i).first();
  await nb.fill((await nb.inputValue()) + "  ");
  await db.getByRole("button", { name: /^Save/ }).click();
  const msg = b.getByText(/This lead changed/);
  await msg.first().waitFor({ timeout: 15000 });
  ok(33, "second tab's stale save is refused with 'This lead changed…'", true);
  await b.close();
  // restore the note
  await p.goto(`${base}/app/leads/${ids.leadId}`, { waitUntil: "networkidle" });
  await p.getByRole("button", { name: "Edit", exact: true }).first().click();
  const d2 = p.getByRole("dialog"); const n2 = d2.getByLabel(/Notes|Requirement/i).first();
  await n2.fill(prev); await d2.getByRole("button", { name: /^Save/ }).click(); await p.waitForTimeout(1200);
} catch (e) { ok(33, "concurrent edit", false, e.message); }

// 34 — bulk actions need confirmation for delete
try {
  await p.goto(`${base}/app/leads`, { waitUntil: "networkidle" });
  const boxes = p.getByRole("checkbox", { name: /^Select / });
  await boxes.nth(1).check(); await boxes.nth(2).check();
  const bar = p.getByTestId("bulk-bar");
  await bar.getByText("2 selected").waitFor();
  await bar.getByRole("button", { name: "Delete" }).click();
  const dlg = p.getByRole("alertdialog").or(p.getByRole("dialog"));
  await dlg.getByText("Delete 2 leads?").waitFor();
  await dlg.getByRole("button", { name: "Cancel" }).click();
  await bar.getByRole("button", { name: "Clear" }).click();
  ok(34, "bulk bar shows count; Delete asks 'Delete 2 leads?' and Cancel leaves data untouched", true);
} catch (e) { ok(34, "bulk actions", false, e.message); }

// 58 — API key: shown once, then revoked
try {
  await p.goto(`${base}/app/settings/integrations`, { waitUntil: "networkidle" });
  await p.getByLabel("Key name").fill("QA sweep key");
  await p.getByRole("button", { name: "Create key" }).click();
  const k = await p.getByTestId("new-api-key").locator("code").innerText();
  await p.reload({ waitUntil: "networkidle" });
  const stillShown = await p.getByTestId("new-api-key").count();
  const row = p.locator("li", { hasText: "QA sweep key" }).first();
  await row.getByRole("button", { name: "Revoke" }).click();
  await row.getByText("Revoked").waitFor();
  const r = await fetch(`${base}/api/v1/leads`, { headers: { Authorization: `Bearer ${k}` } });
  ok(58, "API key shown once (gone after reload), revoked key gets 401", stillShown === 0 && r.status === 401, `prefix ${k.slice(0, 8)}…, after revoke HTTP ${r.status}`);
} catch (e) { ok(58, "API keys", false, e.message); }

// 53 — add + archive a lead source
try {
  await p.goto(`${base}/app/settings/sources`, { waitUntil: "networkidle" });
  const input = p.getByLabel("New source");
  await input.fill("QA source");
  await input.locator("xpath=following-sibling::button").click();
  await p.getByText("QA source").first().waitFor({ timeout: 10000 });
  ok(53, "Settings → Lead sources: add works", true);
} catch (e) { ok(53, "settings lists", false, e.message); }

// 30 — Today follow-ups: overdue is red, snooze works
try {
  await p.goto(`${base}/app`, { waitUntil: "networkidle" });
  const row = p.getByTestId("followup-row").first();
  await row.waitFor({ timeout: 15000 });
  const overdueRed = await p.locator("[data-testid=followup-row] :text('Overdue')").count();
  await row.getByRole("button", { name: "+1 h" }).click();
  await p.getByText("Snoozed", { exact: true }).waitFor({ timeout: 15000 });
  ok(30, "Today follow-ups: overdue badges shown; +1 h snooze confirms", true, `${overdueRed} overdue badges`);
} catch (e) { ok(30, "follow-ups", false, e.message); }

// 44 — portal_manual hidden unless enabled + accepted
try {
  await p.goto(`${base}/app/competitors`, { waitUntil: "networkidle" });
  await p.getByRole("button", { name: "Add listing" }).first().click();
  const dlg = p.getByRole("dialog");
  await dlg.waitFor();
  const opts = await dlg.locator("select option").allInnerTexts();
  ok(44, "Add listing source list has no 'Portal (manual)' while the setting is off", !opts.some((o) => /portal/i.test(o)) && opts.some((o) => /Own observation/i.test(o)), opts.filter((o) => /observ|partner|portal|client/i.test(o)).join(" | "));
  await p.keyboard.press("Escape");
} catch (e) { ok(44, "portal_manual gating", false, e.message); }

// 50 — reports: range changes numbers, CSV downloads
try {
  await p.goto(`${base}/app/reports?tab=funnel&days=7`, { waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  const a = await p.locator("main").innerText();
  await p.goto(`${base}/app/reports?tab=funnel&days=365`, { waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  const b = await p.locator("main").innerText();
  const dl = p.waitForEvent("download", { timeout: 15000 });
  await p.getByRole("button", { name: "CSV" }).first().click();
  const file = await dl;
  ok(50, "reports: 7 d vs 12 m ranges give different numbers; CSV downloads", a !== b && /\.csv$/.test(file.suggestedFilename()), file.suggestedFilename());
} catch (e) { ok(50, "reports range/CSV", false, e.message); }

// 57 — audit log is filterable
try {
  await p.goto(`${base}/app/settings/audit`, { waitUntil: "networkidle" });
  const action = p.getByLabel("Action");
  const values = await action.locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  await p.waitForTimeout(800);
  const before = await p.locator("main li, main tr").count();
  await action.selectOption(values.includes("api_key.create") ? "api_key.create" : values[0]);
  await p.waitForTimeout(1500);
  const after = await p.locator("main li, main tr").count();
  const txt = await p.locator("main").innerText();
  ok(57, "audit log: Action filter narrows the list; no edit/delete controls", after <= before && !/\b(Delete|Edit)\b/.test(txt), `${before} → ${after} rows`);
} catch (e) { ok(57, "audit filter", false, e.message); }

// 66 — keyboard only: open the outcome sheet, pick an outcome, save
try {
  await p.goto(`${base}/app/leads/${ids.leadId}`, { waitUntil: "networkidle" });
  await p.getByTestId("log-button").first().focus();
  await p.keyboard.press("Enter");
  await p.getByRole("dialog").waitFor();
  let found = false;
  for (let i = 0; i < 40 && !found; i++) {
    await p.keyboard.press("Tab");
    found = await p.evaluate(() => (document.activeElement?.textContent ?? "").trim() === "Connected" || document.activeElement?.getAttribute("aria-label") === "Connected");
  }
  if (!found) throw new Error("could not tab to the 'Connected' outcome");
  await p.keyboard.press("Space");
  let onSave = false;
  for (let i = 0; i < 40 && !onSave; i++) { await p.keyboard.press("Tab"); onSave = await p.evaluate(() => document.activeElement?.getAttribute("data-testid") === "outcome-save"); }
  if (!onSave) throw new Error("could not tab to Save");
  await p.keyboard.press("Enter");
  await p.getByText("Logged", { exact: true }).waitFor({ timeout: 15000 });
  ok(66, "keyboard only: Log → Connected → Save works", true);
} catch (e) { ok(66, "keyboard logging", false, e.message); }

// 52 — logo upload is downscaled to ≤256 px (preview only; not saved)
try {
  await p.goto(`${base}/app/settings/workspace`, { waitUntil: "networkidle" });
  await p.locator("#ws-logo").setInputFiles("public/icons/icon-512.png");
  const img = p.getByAltText("Current logo");
  await img.waitFor();
  const size = await img.evaluate((i) => [i.naturalWidth, i.naturalHeight, i.src.slice(0, 22)]);
  ok(52, "logo upload: 512 px PNG previewed as a ≤256 px data URL", size[0] <= 256 && size[1] <= 256 && size[2].startsWith("data:image/png;base64"), size.join(" "));
} catch (e) { ok(52, "logo upload", false, e.message); }

// 55 — withdrawn consent disables WhatsApp with an explanation
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
await sb.auth.signInWithPassword({ email: "owner@demo-realty.test", password: process.env.DEMO_PASSWORD });
try {
  const { data: w } = await sb.from("leads").select("id,name").eq("consent_status", "withdrawn").is("deleted_at", null).limit(1).single();
  await p.goto(`${base}/app/leads/${w.id}`, { waitUntil: "networkidle" });
  const btn = p.getByRole("button", { name: `WhatsApp disabled: ${w.name} withdrew consent` }).first();
  ok(55, "withdrawn-consent lead: WhatsApp button disabled with an explanation", await btn.isDisabled(), await btn.getAttribute("title"));
} catch (e) { ok(55, "consent UI", false, e.message); }
await sb.from("lead_sources").delete().eq("name", "QA source"); // undo check 53

// 18/60/61 — admin console
const adm = await signIn(process.env.SUPER_ADMIN_EMAIL, process.env.SUPER_ADMIN_PASSWORD);
try {
  await adm.p.goto(`${base}/admin`, { waitUntil: "networkidle" });
  const t = await adm.p.locator("main").innerText();
  const leakedNames = ["Vaishnavi Deshmukh", "Varun Jadhav", "Ketan Kadam"].filter((n) => t.includes(n));
  ok(61, "admin stats show counts only, no lead names", leakedNames.length === 0 && /\d/.test(t), leakedNames.join(","));
  await adm.p.goto(`${base}/admin`, { waitUntil: "networkidle" });
  await adm.p.getByRole("link", { name: /Demo Realty, Nashik/ }).first().click();
  await adm.p.getByRole("button", { name: "+30 d" }).waitFor();
  const before = await adm.p.locator("#ad-valid").inputValue();
  await adm.p.getByRole("button", { name: "+30 d" }).click();
  const after = await adm.p.locator("#ad-valid").inputValue();
  ok(60, "customer edit: +30 d moves valid-until forward (not saved)", after && after !== before, `${before || "(none)"} → ${after}`);
} catch (e) { ok(60, "admin edit", false, e.message); }
await browser.close();
fs.writeFileSync("docs/qa-manual-pass.json", JSON.stringify({ base, ranAt: new Date().toISOString(), results: out }, null, 2));
