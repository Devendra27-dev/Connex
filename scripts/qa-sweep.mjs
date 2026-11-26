// Automated part of the manual QA script (docs/QA-CHECKLIST.md). Runs against a production server.
// Usage: NODE_USE_ENV_PROXY=1 node scripts/qa-sweep.mjs [baseUrl]   → writes docs/qa-sweep.json
import { chromium } from "playwright";
import { config } from "dotenv";
import fs from "node:fs";
config({ path: ".env.local" });

const base = process.argv[2] ?? "http://localhost:3000";
const results = [];
const check = (id, name, pass, detail = "") => {
  results.push({ id, name, pass: !!pass, detail: String(detail).slice(0, 300) });
  console.log(`${pass ? "PASS" : "FAIL"} ${id} ${name}${detail ? ` — ${String(detail).slice(0, 160)}` : ""}`);
};
const IGNORE = [/favicon/, /Download the React DevTools/];

const browser = await chromium.launch();

async function signIn(email, password, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const p = await ctx.newPage();
  await p.goto(`${base}/login`);
  await p.fill("#email", email);
  await p.fill("#password", password);
  await p.click("[data-testid=login-submit]");
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 });
  return { ctx, p };
}

// ---- HTTP-level checks -----------------------------------------------------------------------------
const req = (await browser.newContext()).request;
{
  const r = await req.get(`${base}/`);
  const h = r.headers();
  check("SEC-1", "CSP header present with default-src 'self'", /default-src 'self'/.test(h["content-security-policy"] ?? ""), h["content-security-policy"]);
  check("SEC-2", "HSTS header", /max-age=\d+/.test(h["strict-transport-security"] ?? ""), h["strict-transport-security"]);
  check("SEC-3", "X-Frame-Options DENY on site pages", h["x-frame-options"] === "DENY", h["x-frame-options"]);
  check("SEC-4", "Referrer-Policy set", !!h["referrer-policy"], h["referrer-policy"]);
  check("SEC-5", "Permissions-Policy set", !!h["permissions-policy"], h["permissions-policy"]);
  check("SEC-6", "X-Content-Type-Options nosniff", h["x-content-type-options"] === "nosniff");
  const f = await req.get(`${base}/f/not-a-real-token`);
  const fh = f.headers();
  check("SEC-7", "/f/* embeddable (frame-ancestors *, no XFO DENY)", /frame-ancestors \*/.test(fh["content-security-policy"] ?? "") && fh["x-frame-options"] !== "DENY", fh["content-security-policy"]);
  check("ERR-1", "unknown public form token returns 404", f.status() === 404, f.status());
  const api = await req.get(`${base}/api/v1/leads`);
  check("API-1", "REST API without key → 401 JSON", api.status() === 401 && /json/.test(api.headers()["content-type"] ?? ""), api.status());
  const cron = await req.get(`${base}/api/cron/push`);
  check("SEC-8", "cron route without secret is refused (401/403)", [401, 403].includes(cron.status()), cron.status());
  const pdf = await req.get(`${base}/api/quotes/00000000-0000-0000-0000-000000000000/pdf`);
  check("SEC-9", "quote PDF requires a session", [401, 403, 404].includes(pdf.status()), pdf.status());
  const nf = await req.get(`${base}/definitely-not-here`);
  check("ERR-2", "unknown URL → 404 status", nf.status() === 404, nf.status());
  const app = await req.get(`${base}/app`, { maxRedirects: 0 });
  check("AUTH-1", "/app without a session redirects to /login", [302, 303, 307, 308].includes(app.status()) && /\/login/.test(app.headers()["location"] ?? ""), `${app.status()} ${app.headers()["location"]}`);
  const adm = await req.get(`${base}/admin`, { maxRedirects: 0 });
  check("AUTH-2", "/admin without a session redirects to /login", [302, 303, 307, 308].includes(adm.status()), adm.status());
  const q = await req.get(`${base}/q/not-a-token`);
  check("ERR-3", "unknown quote share link → 404", q.status() === 404, q.status());
}

// ---- Responsive + console sweep --------------------------------------------------------------------
const PUBLIC = ["/", "/how-it-works", "/compare", "/security", "/data-policy", "/privacy", "/terms", "/dpa", "/demo", "/contact", "/login", "/forgot-password"];
const owner = await signIn("owner@demo-realty.test", process.env.DEMO_PASSWORD);
const ids = JSON.parse(fs.readFileSync("docs/screens/.ids.json", "utf8"));
const SETTINGS = ["profile", "workspace", "team", "stages", "locations", "sources", "reasons", "rules", "consent", "rivals", "templates", "integrations", "data", "audit"];
const APP = ["/app", "/app/leads", "/app/leads?mode=kanban", `/app/leads/${ids.leadId}`, "/app/leads/import", "/app/competitors", "/app/quote", "/app/reports", ...SETTINGS.map((s) => `/app/settings/${s}`)];
const WIDTHS = [360, 768, 1024, 1440];

async function sweep(ctxFactory, paths, label) {
  const bad = [];
  for (const w of WIDTHS) {
    const ctx = await ctxFactory(w);
    const p = await ctx.newPage();
    const errs = [];
    p.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !IGNORE.some((r) => r.test(m.text()))) errs.push(m.text()); });
    p.on("pageerror", (e) => errs.push(e.message));
    for (const path of paths) {
      errs.length = 0;
      const res = await p.goto(`${base}${path}`, { waitUntil: "networkidle", timeout: 90000 });
      await p.waitForTimeout(400);
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const h1 = await p.locator("h1").count();
      if (!res || res.status() >= 400) bad.push(`${w}px ${path}: HTTP ${res?.status()}`);
      if (overflow > 0) bad.push(`${w}px ${path}: horizontal overflow ${overflow}px`);
      if (h1 < 1) bad.push(`${w}px ${path}: no h1`);
      if (errs.length) bad.push(`${w}px ${path}: console ${errs.join(" | ")}`);
    }
    await p.close();
    if (ctx !== owner.ctx) await ctx.close();
  }
  check(`RESP-${label}`, `${label}: ${paths.length} pages × ${WIDTHS.join("/")} px — HTTP OK, h1, no horizontal scroll, clean console`, bad.length === 0, bad.join("; "));
}
await sweep((w) => browser.newContext({ viewport: { width: w, height: 900 } }), PUBLIC, "public");
const ownerState = await owner.ctx.storageState();
await sweep((w) => browser.newContext({ viewport: { width: w, height: 900 }, storageState: ownerState }), APP, "app");

// ---- Behaviour checks (owner) -------------------------------------------------------------------
{
  const p = owner.p;
  await p.goto(`${base}/app/leads/${ids.leadId}`, { waitUntil: "networkidle" });
  const tel = await p.locator('a[href^="tel:+91"]').first().getAttribute("href");
  check("UX-1", "lead detail Call button is a tel:+91… link", /^tel:\+91\d{10}$/.test(tel ?? ""), tel);
  await p.goto(`${base}/app`, { waitUntil: "networkidle" });
  await p.keyboard.press("Control+k");
  const palette = await p.getByRole("dialog").isVisible().catch(() => false);
  check("UX-2", "Ctrl/⌘+K opens global search", palette);
  await p.keyboard.press("Escape");
  await p.goto(`${base}/app/settings/not-a-section`);
  check("ERR-4", "unknown settings section shows 404", (await p.locator("h1").first().innerText()).match(/not found|404|doesn/i), await p.locator("h1").first().innerText());
  await p.goto(`${base}/admin`);
  const adminText = await p.locator("body").innerText();
  check("AUTH-3", "workspace owner cannot open the Super Admin console", !/Customers/.test(adminText) || /not allowed|no access|permission/i.test(adminText), adminText.slice(0, 120));
}

// ---- Agent permissions ----------------------------------------------------------------------------
{
  const agent = await signIn("ravi@demo-realty.test", process.env.DEMO_PASSWORD);
  const p = agent.p;
  await p.goto(`${base}/app/settings/team`, { waitUntil: "networkidle" });
  const t = await p.locator("main").innerText();
  check("PERM-1", "agent sees a no-permission state on Settings → Team", /permission|not allowed|owner or manager|don.t have access/i.test(t), t.slice(0, 160));
  await p.goto(`${base}/app/settings/data`, { waitUntil: "networkidle" });
  const d = await p.locator("main").innerText();
  check("PERM-2", "agent cannot reach Data & privacy (export)", /permission|not allowed|owner|don.t have access/i.test(d), d.slice(0, 160));
  await p.goto(`${base}/app/leads`, { waitUntil: "networkidle" });
  const exportBtn = await p.getByRole("button", { name: /export/i }).count();
  check("PERM-3", "agent has no Export button on Leads", exportBtn === 0, `export buttons: ${exportBtn}`);
  await p.goto(`${base}/app/reports?tab=leaderboard`, { waitUntil: "networkidle" });
  const lb = await p.locator("main").innerText();
  check("PERM-4", "agent cannot see the team leaderboard", !/Leaderboard[\s\S]*Priya[\s\S]*Sneha/.test(lb), lb.slice(0, 160));
  await agent.ctx.close();
}

// ---- Keyboard / a11y basics -----------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(`${base}/login`);
  let reached = false;
  for (let i = 0; i < 12 && !reached; i++) { await p.keyboard.press("Tab"); reached = await p.evaluate(() => document.activeElement?.id === "email"); }
  check("A11Y-1", "login email field reachable by keyboard", reached);
  const outline = await p.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== "none" || s.boxShadow !== "none"; });
  check("A11Y-2", "focused field has a visible focus indicator", outline);
  await p.goto(`${base}/demo`);
  const unlabeled = await p.evaluate(() => [...document.querySelectorAll("input:not([type=hidden]):not([tabindex='-1']),select,textarea")].filter((el) => !el.labels?.length && !el.getAttribute("aria-label") && !el.getAttribute("aria-hidden") && el.offsetParent !== null).map((el) => el.name || el.id));
  check("A11Y-3", "every visible demo-form control has a label", unlabeled.length === 0, unlabeled.join(","));
  await p.goto(`${base}/`);
  const imgsNoAlt = await p.evaluate(() => [...document.querySelectorAll("img")].filter((i) => !i.hasAttribute("alt")).length);
  check("A11Y-4", "home page images all have alt attributes", imgsNoAlt === 0, imgsNoAlt);
  const lang = await p.evaluate(() => document.documentElement.lang);
  check("A11Y-5", "html lang set", lang === "en", lang);
  await ctx.close();
}

// ---- Offline shell ------------------------------------------------------------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: ownerState });
  const p = await ctx.newPage();
  await p.goto(`${base}/app`, { waitUntil: "networkidle" });
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.reload({ waitUntil: "networkidle" });
  await ctx.setOffline(true);
  await p.reload().catch(() => {});
  await p.waitForTimeout(1500);
  const body = await p.locator("body").innerText().catch(() => "");
  check("PWA-1", "reloading Today while offline shows the cached app or the offline page (no browser error page)", body.length > 20 && !/ERR_INTERNET_DISCONNECTED|No internet/.test(body), body.slice(0, 120));
  await ctx.close();
}

await browser.close();
fs.writeFileSync("docs/qa-sweep.json", JSON.stringify({ base, ranAt: new Date().toISOString(), results }, null, 2));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
