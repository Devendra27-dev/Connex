// Captures docs/screens/*.png from a running server (default http://localhost:3000) using the seeded demo workspace.
import { chromium } from "playwright";
import { config } from "dotenv";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
config({ path: ".env.local" });
const base = process.argv[2] ?? "http://localhost:3000";
const out = "docs/screens";
fs.mkdirSync(out, { recursive: true });

async function session(browser, email, password, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, ...opts });
  const p = await ctx.newPage();
  await p.goto(`${base}/login`);
  await p.fill("#email", email);
  await p.fill("#password", password);
  await p.click("[data-testid=login-submit]");
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 });
  return p;
}
async function shot(p, path, name, { full = false, wait = 2500, before } = {}) {
  await p.goto(`${base}${path}`, { waitUntil: "networkidle", timeout: 120000 });
  if (before) await before(p);
  await p.waitForTimeout(wait);
  await p.screenshot({ path: `${out}/${name}.png`, fullPage: full });
  console.log("saved", name);
}

const browser = await chromium.launch();
// public
const pub = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
await shot(pub, "/", "home", { full: true, wait: 800 });
await shot(pub, "/demo", "demo", { wait: 800 });
// owner app
const owner = await session(browser, "owner@demo-realty.test", process.env.DEMO_PASSWORD);
await shot(owner, "/app", "today");
await shot(owner, "/app/leads?mode=kanban", "kanban");
await shot(owner, "/app/competitors", "competitors");
await shot(owner, "/app/reports", "overview", { full: true });
await shot(owner, "/app/reports?tab=funnel&days=90", "reports");
const { leadId, quoteId } = JSON.parse(fs.readFileSync("docs/screens/.ids.json", "utf8"));
await shot(owner, `/app/leads/${leadId}`, "lead-detail");
await shot(owner, `/app/quote?id=${quoteId}`, "quote");
const pdf = await owner.request.get(`${base}/api/quotes/${quoteId}/pdf`);
fs.writeFileSync(`${out}/quote.pdf`, await pdf.body());
try { execFileSync("pdftoppm", ["-png", "-r", "110", "-singlefile", `${out}/quote.pdf`, `${out}/quote-pdf`]); console.log("saved quote-pdf"); } catch { console.log("pdftoppm missing; kept quote.pdf"); }
// mobile Today
const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mp = await mobileCtx.newPage();
await mp.goto(`${base}/login`); await mp.fill("#email", "ravi@demo-realty.test"); await mp.fill("#password", process.env.DEMO_PASSWORD); await mp.click("[data-testid=login-submit]");
await mp.waitForURL((u) => !u.pathname.startsWith("/login"));
await shot(mp, "/app", "today-mobile");
// admin
const admin = await session(browser, process.env.SUPER_ADMIN_EMAIL, process.env.SUPER_ADMIN_PASSWORD);
await shot(admin, "/admin", "admin-console");
await browser.close();
