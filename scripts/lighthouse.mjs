// Runs Lighthouse (mobile, simulated throttling) on public pages and, with a signed-in cookie, on Today and Leads.
// Usage: node scripts/lighthouse.mjs [baseUrl]   (needs a running production server)
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execFileP = promisify(execFile);
import fs from "node:fs";
import { chromium } from "playwright";
import { config } from "dotenv";
config({ path: ".env.local" });

const base = process.argv[2] ?? "http://localhost:3000";
const chrome = process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium";
const out = "docs/lighthouse";
fs.mkdirSync(out, { recursive: true });

// Signed-in pages: log in inside a persistent Chrome profile that exposes a debugging port, then point Lighthouse
// at that browser (--port). Injecting a Cookie header is not enough: the browser Supabase client reads the session
// from document.cookie, so header-only auth produces 401s from the data API.
async function signedInBrowser() {
  const dir = fs.mkdtempSync("/tmp/lh-profile-");
  const ctx = await chromium.launchPersistentContext(dir, { executablePath: chrome, args: ["--remote-debugging-port=9223"] });
  const p = await ctx.newPage();
  await p.goto(`${base}/login`);
  await p.fill("#email", "owner@demo-realty.test");
  await p.fill("#password", process.env.DEMO_PASSWORD ?? "");
  await p.click("[data-testid=login-submit]");
  await p.waitForURL((u) => !u.pathname.startsWith("/login"));
  await p.goto(`${base}/app`, { waitUntil: "networkidle" });
  await p.goto("about:blank");
  return ctx;
}

async function run(path, name, port) {
  const args = [
    "lighthouse", `${base}${path}`, `--chrome-path=${chrome}`, "--chrome-flags=--headless=new --no-sandbox",
    "--only-categories=performance,accessibility,best-practices,seo", "--output=json", `--output-path=${out}/${name}.json`, "--quiet",
  ];
  if (port) { args.splice(2, 2, `--port=${port}`); args.push("--disable-storage-reset"); }
  await execFileP("npx", args, { maxBuffer: 64 * 1024 * 1024 });
  const r = JSON.parse(fs.readFileSync(`${out}/${name}.json`, "utf8"));
  const s = Object.fromEntries(Object.entries(r.categories).map(([k, v]) => [k, Math.round(v.score * 100)]));
  const lcp = r.audits["largest-contentful-paint"].displayValue, cls = r.audits["cumulative-layout-shift"].displayValue;
  return { page: path, ...s, lcp, cls };
}

const results = [];
for (const [path, name] of [["/", "home"], ["/how-it-works", "how-it-works"], ["/demo", "demo"], ["/login", "login"]]) results.push(await run(path, name));
const ctx = await signedInBrowser();
try {
  for (const [path, name] of [["/app", "today"], ["/app/leads", "leads"]]) results.push(await run(path, name, 9223));
} finally {
  await ctx.close();
}
fs.writeFileSync(`${out}/summary.json`, JSON.stringify(results, null, 2));
console.table(results);
