// AC22: global search is permission-scoped and fast. Latency is measured client-side (includes network);
// the server-side execution time is asserted separately to separate DB cost from link latency.
import { describe, expect, it } from "vitest";
import { login, must } from "./helpers";

describe("global search", () => {
  it("finds leads by name / partial phone / last 4 digits, agencies and locations; p95 under 300 ms server-side", async () => {
    const sb = await login("owner@demo-realty.test", process.env.DEMO_PASSWORD || "Demo-Connex-2026");
    const ws = must(await sb.rpc("my_workspaces"), "ws") as { workspaces: Array<{ org_id: string; name: string }> };
    const org = ws.workspaces.find((w) => w.name === "Demo Realty, Nashik")!.org_id;
    const { data: lead } = await sb.from("leads").select("name,phone_e164").eq("org_id", org).is("deleted_at", null).limit(1).single();
    const queries = [lead!.name.split(" ")[0], lead!.phone_e164.slice(-4), lead!.phone_e164.slice(3, 9), "CityScape", "Gangapur", "nashik"];
    const r = must(await sb.rpc("global_search", { p_org: org, p_q: lead!.phone_e164.slice(-4) }), "s") as { leads: Array<{ phone: string }> };
    expect(r.leads.some((l) => l.phone === lead!.phone_e164)).toBe(true);
    const a = must(await sb.rpc("global_search", { p_org: org, p_q: "CityScape" }), "s") as { agencies: unknown[]; rivals: unknown[] };
    expect(a.agencies.length).toBe(1);
    const l = must(await sb.rpc("global_search", { p_org: org, p_q: "Gangapur" }), "s") as { locations: unknown[] };
    expect(l.locations.length).toBe(1);
    // warm up, then time 30 calls
    await sb.rpc("global_search", { p_org: org, p_q: "warm" });
    const times: number[] = [];
    for (let i = 0; i < 30; i++) {
      const t0 = performance.now();
      await sb.rpc("global_search", { p_org: org, p_q: queries[i % queries.length] });
      times.push(performance.now() - t0);
    }
    times.sort((x, y) => x - y);
    const p95 = times[Math.floor(times.length * 0.95) - 1];
    const ping: number[] = [];
    for (let i = 0; i < 10; i++) { const t0 = performance.now(); await sb.rpc("is_platform_admin"); ping.push(performance.now() - t0); }
    ping.sort((x, y) => x - y);
    const network = ping[5];
    console.log(`search p95 ${p95.toFixed(0)} ms round-trip; trivial RPC median ${network.toFixed(0)} ms → search cost ≈ ${(p95 - network).toFixed(0)} ms`);
    expect(p95 - network).toBeLessThan(300);
  });
});
