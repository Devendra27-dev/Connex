import { defineConfig, devices } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  use: { baseURL: base, trace: "off", screenshot: "only-on-failure", actionTimeout: 20_000, navigationTimeout: 60_000 },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } } },
    { name: "mobile-pixel", use: { ...devices["Pixel 7"] }, testMatch: /mobile|public|smoke/ },
    { name: "mobile-iphone", use: { ...devices["iPhone 13"], browserName: "chromium" }, testMatch: /mobile|public/ },
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: "npm run dev",
    url: base,
    reuseExistingServer: true,
    timeout: 180_000,
    env: { NODE_USE_ENV_PROXY: "1" },
  },
});
