// Runs Lighthouse (mobile, simulated throttling) on public pages and, with a signed-in cookie, on Today and Leads.
// Usage: node scripts/lighthouse.mjs [baseUrl]   (needs a running production server)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { chromium } from "playwright";
import { config } from "dotenv";
config({ path: ".env.local" });

const base = process.argv[2] ?? "http://localhost:3000";
const chrome = process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium";
const out = "docs/lighthouse";
fs.mkdirSync(out, { recursive: true });

async function cookieHeader() {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(`${base}/login`);
  await p.fill("#email", "owner@demo-realty.test");
  await p.fill("#password", process.env.DEMO_PASSWORD ?? "");
  await p.click("[data-testid=login-submit]");
  await p.waitForURL((u) => !u.pathname.startsWith("/login"));
  const cookies = await p.context().cookies();
  await b.close();
  return cookies.map((c) => `${c.name}=${c.value}`).join("; ");
}

function run(path, name, cookie) {
  const args = [
    "lighthouse", `${base}${path}`, `--chrome-path=${chrome}`, "--chrome-flags=--headless=new --no-sandbox",
    "--only-categories=performance,accessibility,best-practices,seo", "--output=json", `--output-path=${out}/${name}.json`, "--quiet",
  ];
  if (cookie) args.push(`--extra-headers=${JSON.stringify({ Cookie: cookie })}`);
  execFileSync("npx", args, { stdio: "inherit" });
  const r = JSON.parse(fs.readFileSync(`${out}/${name}.json`, "utf8"));
  const s = Object.fromEntries(Object.entries(r.categories).map(([k, v]) => [k, Math.round(v.score * 100)]));
  const lcp = r.audits["largest-contentful-paint"].displayValue, cls = r.audits["cumulative-layout-shift"].displayValue;
  return { page: path, ...s, lcp, cls };
}

const results = [];
for (const [path, name] of [["/", "home"], ["/how-it-works", "how-it-works"], ["/demo", "demo"], ["/login", "login"]]) results.push(run(path, name));
const cookie = await cookieHeader();
for (const [path, name] of [["/app", "today"], ["/app/leads", "leads"]]) results.push(run(path, name, cookie));
fs.writeFileSync(`${out}/summary.json`, JSON.stringify(results, null, 2));
console.table(results);
