import { test as base, expect, type Page } from "@playwright/test";
import fs from "node:fs";

export type State = { orgId: string; owner: { email: string; password: string }; agent: { email: string; password: string } };
export const state = (): State => JSON.parse(fs.readFileSync("tests/e2e/.state.json", "utf8"));

// Any console error/warning fails the test (spec §11). Known-benign dev-only noise is filtered.
const IGNORE = [/ERR_INTERNET_DISCONNECTED/, /Download the React DevTools/, /\[Fast Refresh\]/, /\[HMR\]/, /webpack-hmr/, /favicon/];
export const test = base.extend<{ consoleGuard: void }>({
  consoleGuard: [async ({ page }, use) => {
    const problems: string[] = [];
    page.on("console", (m) => {
      if ((m.type() === "error" || m.type() === "warning") && !IGNORE.some((r) => r.test(m.text()))) problems.push(`${m.type()}: ${m.text()}`);
    });
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    await use();
    expect(problems, "browser console must be clean").toEqual([]);
  }, { auto: true }],
});
export { expect };

export async function login(page: Page, email: string, password: string, next = "/app") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByTestId("login-submit").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

export function randomMobile() {
  return `9${Math.floor(100000000 + Math.random() * 899999999)}`;
}
