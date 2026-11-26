// AC29 (minus pricing), AC33 no pricing strings, AC34 no "Live", SEO files, demo form, takedown form, 404s.
import { test, expect } from "./fixtures";

const PUBLIC = ["/", "/how-it-works", "/compare", "/security", "/data-policy", "/privacy", "/terms", "/dpa", "/demo", "/contact", "/login"];
const BANNED = [/Pricing/, /₹\s?499/, /₹\s?999/, /\$19\b/, /\$39\b/, /free trial/i, /\bLive\b/];

test("public pages render, have one h1, and contain no pricing / trial / 'Live' strings (AC33, AC34)", async ({ page }) => {
  for (const path of PUBLIC) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    const html = await page.content();
    const text = await page.locator("body").innerText();
    for (const re of BANNED) {
      expect(re.test(text), `${path} visible text matches ${re}`).toBe(false);
      expect(re.test(html.replace(/<script[\s\S]*?<\/script>/g, "")), `${path} markup matches ${re}`).toBe(false);
    }
    await expect(page.locator("h1"), path).toHaveCount(1);
    expect(await page.title(), path).toMatch(/Connex/);
    const desc = await page.locator('meta[name="description"]').getAttribute("content");
    expect(desc?.length ?? 0, `${path} meta description`).toBeGreaterThan(30);
  }
});

test("/pricing and /signup are real 404s, not redirects", async ({ request }) => {
  for (const p of ["/pricing", "/signup", "/trial"]) {
    const r = await request.get(p, { maxRedirects: 0 });
    expect(r.status(), p).toBe(404);
  }
});

test("legal pages carry the v0 banner and processor/fiduciary roles", async ({ page }) => {
  for (const p of ["/privacy", "/terms", "/dpa", "/data-policy"]) {
    await page.goto(p);
    await expect(page.getByText("v0 pilot terms — under review.")).toBeVisible();
  }
  await page.goto("/dpa");
  await expect(page.getByText("Data Processor", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Data Fiduciary", { exact: false }).first()).toBeVisible();
});

test("book a demo: validation, honeypot-safe submit, thank-you", async ({ page }, info) => {
  await page.goto("/demo");
  await page.getByTestId("demo-submit").click();
  await expect(page.getByText("Enter your name")).toBeVisible();
  await expect(page.getByText("Please agree so we can contact you")).toBeVisible();
  await page.getByLabel("Your name").fill(`E2E Tester ${info.project.name}`);
  await page.getByLabel("Brokerage").fill("E2E Test Realty");
  await page.getByLabel("City").fill("Nashik");
  await page.getByLabel("Team size").selectOption("3–5");
  await page.getByLabel("Phone / WhatsApp").fill("98765 43210");
  await page.getByRole("checkbox").check();
  await page.getByTestId("demo-submit").click();
  // Every test run shares one IP; after 5 submissions/hour the limiter answers (by design).
  await expect(page.getByTestId("demo-thanks").or(page.getByText("Too many submissions from your connection"))).toBeVisible();
});

test("takedown request form", async ({ page }) => {
  await page.goto("/data-policy#takedown");
  await page.getByLabel("Your name").fill("E2E Agency Person");
  await page.getByLabel("Email or phone").fill("e2e@example.com");
  await page.getByLabel("Which entry, and why?").fill("E2E test: please remove the College Road 2 BHK entry.");
  await page.getByRole("button", { name: "Send removal request" }).click();
  await expect(page.getByTestId("takedown-done").or(page.getByText("Too many submissions from your connection"))).toBeVisible();
});

test("SEO + PWA files", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/how-it-works");
  expect(sitemap).not.toContain("/pricing");
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /app");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.name).toBe("Connex");
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  const og = await request.get("/opengraph-image");
  expect(og.headers()["content-type"]).toContain("image/png");
  const sw = await request.get("/sw.js");
  expect(sw.status()).toBe(200);
  for (const p of ["/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png", "/offline.html"]) expect((await request.get(p)).status(), p).toBe(200);
});

test("mobile nav opens and links to Book a demo", async ({ page }, info) => {
  test.skip(info.project.name === "desktop", "mobile only");
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.locator("#mobile-nav")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#mobile-nav")).toBeHidden();
  await expect(page.getByRole("button", { name: "Open menu" })).toBeFocused();
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.locator("#mobile-nav").getByRole("link", { name: "Book a demo" }).click();
  await expect(page).toHaveURL(/\/demo$/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
