// Fails CI if a prerendered public page ships more first-load JS (gzip) than the budget.
// Measures the actual <script src="/_next/static/..."> assets referenced by each built HTML page.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
const BUDGET_KB = Number(process.env.BUNDLE_BUDGET_KB ?? 300);
const root = ".next/server/app";
const pages = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p); else if (f.name.endsWith(".html") && !f.name.startsWith("_")) pages.push(p);
  }
})(root);
const rows = [];
let worst = 0;
for (const page of pages) {
  const html = fs.readFileSync(page, "utf8");
  const srcs = [...new Set([...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]))];
  const bytes = srcs.reduce((s, src) => { const f = path.join(".next", src.replace("/_next/", "")); return s + (fs.existsSync(f) ? zlib.gzipSync(fs.readFileSync(f)).length : 0); }, 0);
  worst = Math.max(worst, bytes);
  rows.push({ page: page.replace(root, "").replace(".html", "") || "/", js_kb_gzip: Math.round(bytes / 1024) });
}
console.table(rows.sort((a, b) => b.js_kb_gzip - a.js_kb_gzip));
if (worst / 1024 > BUDGET_KB) { console.error(`Bundle budget exceeded: ${Math.round(worst / 1024)} KB > ${BUDGET_KB} KB`); process.exit(1); }
console.log(`OK: heaviest public page ${Math.round(worst / 1024)} KB gzip ≤ ${BUDGET_KB} KB`);
