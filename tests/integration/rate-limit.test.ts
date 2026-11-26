// Rate limiting without Redis: public demo form allows 5 submissions per client per hour.
import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { anon } from "./helpers";

describe("rate limits", () => {
  it("the 6th demo request from one client within the hour is refused", async () => {
    const sb = anon();
    const client = `test-${randomBytes(8).toString("hex")}`;
    const p = { name: "Rate Test", brokerage: "E2E Rate Realty", city: "Nashik", team_size: "3–5", phone: "+919876543210", consent: true };
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await sb.rpc("submit_demo_request", { p, p_client: client }));
    expect(results.slice(0, 5).every((r) => !r.error)).toBe(true);
    expect(results[5].error?.hint).toBe("rate_limited");
  });
  it("login attempts are throttled per email", async () => {
    const sb = anon();
    const email = `nobody-${randomBytes(4).toString("hex")}@example.com`;
    for (let i = 0; i < 10; i++) await sb.rpc("record_failed_login", { p_email: email, p_client: "x" });
    expect((await sb.rpc("login_allowed", { p_email: email, p_client: "y" })).data).toBe(false);
  });
});
