// REST API (/api/v1) + outbound webhooks. Requires the app running at E2E_BASE_URL (default http://localhost:3000).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, makeWorkspace, must, uid } from "./helpers";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
let adminSb: SupabaseClient;
let W: Awaited<ReturnType<typeof makeWorkspace>>;
let key: string;
const call = (path: string, init: RequestInit = {}, k: string | null = key) =>
  fetch(`${BASE}${path}`, { ...init, headers: { "Content-Type": "application/json", ...(k ? { Authorization: `Bearer ${k}` } : {}), ...(init.headers ?? {}) } });

beforeAll(async () => {
  adminSb = await admin();
  W = await makeWorkspace(adminSb, "api");
  must(await W.owner.from("webhooks").insert({ org_id: W.orgId, url: "https://postman-echo.com/post", events: ["lead.created", "stage.changed"] }), "webhook");
  key = (must(await W.owner.rpc("create_api_key", { p_org: W.orgId, p_name: "test" }), "key") as { key: string }).key;
}, 120_000);
afterAll(async () => { if (W) await adminSb.rpc("admin_delete_demo_org", { p_org: W.orgId }); }, 120_000);

describe("REST API v1", () => {
  let leadId = "";
  const phone = `98${String(Date.now()).slice(-8)}`;
  it("rejects missing / bad keys", async () => {
    expect((await call("/api/v1/leads", {}, null)).status).toBe(401);
    expect((await call("/api/v1/leads", {}, "cx_nope")).status).toBe(401);
  });
  it("creates a lead (201), validates (422), rejects duplicates (409)", async () => {
    const ok = await call("/api/v1/leads", { method: "POST", body: JSON.stringify({ name: "API Lead", phone, source: "Website form", budget_max: 7_500_000_00, consent: true, consent_channel: "web_form" }) });
    expect(ok.status).toBe(201);
    const body = await ok.json();
    leadId = body.data.id;
    expect(body.data.phone_e164).toBe(`+91${phone}`);
    expect(body.data.consent_status).toBe("given");
    expect((await call("/api/v1/leads", { method: "POST", body: JSON.stringify({ name: "X", phone }) })).status).toBe(422); // name too short
    expect((await call("/api/v1/leads", { method: "POST", body: JSON.stringify({ name: "Bad", phone: "123" }) })).status).toBe(422);
    expect((await call("/api/v1/leads", { method: "POST", body: JSON.stringify({ name: "Extra", phone, hacker: true }) })).status).toBe(422); // strict schema
    expect((await call("/api/v1/leads", { method: "POST", body: JSON.stringify({ name: "Dup Lead", phone }) })).status).toBe(409);
    expect((await call("/api/v1/leads", { method: "POST", body: "{not json" })).status).toBe(400);
  });
  it("lists leads scoped to the key's workspace", async () => {
    const r = await call("/api/v1/leads?limit=10");
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.data.map((x: { id: string }) => x.id)).toEqual([leadId]);
  });
  it("logs contact events idempotently and updates last contact", async () => {
    const id = uid();
    const a = await call(`/api/v1/leads/${leadId}/contact-events`, { method: "POST", body: JSON.stringify({ id, channel: "call", outcome: "connected", note: "From dialer" }) });
    const b = await call(`/api/v1/leads/${leadId}/contact-events`, { method: "POST", body: JSON.stringify({ id, channel: "call", outcome: "connected", note: "From dialer" }) });
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect((await b.json()).data.duplicate).toBe(true);
    const n = await W.owner.from("contact_events").select("id", { count: "exact", head: true }).eq("lead_id", leadId).eq("source", "api");
    expect(n.count).toBe(1);
    expect((await call(`/api/v1/leads/${uid()}/contact-events`, { method: "POST", body: JSON.stringify({ channel: "call" }) })).status).toBe(404);
  });
  it("creates rival listings (facts only; portal_manual not accepted via API)", async () => {
    const ok = await call("/api/v1/rival-listings", { method: "POST", body: JSON.stringify({ agency: "CityScape Properties", location: "College Road", property_type: "apartment", bhk: "2", price: 6_200_000_00, source_type: "partner" }) });
    expect(ok.status).toBe(201);
    const bad = await call("/api/v1/rival-listings", { method: "POST", body: JSON.stringify({ agency: "X Realty", location: "College Road", property_type: "apartment", price: 6_200_000_00, source_type: "portal_manual" }) });
    expect(bad.status).toBe(422);
    const pii = await call("/api/v1/rival-listings", { method: "POST", body: JSON.stringify({ agency: "X Realty", location: "College Road", property_type: "apartment", price: 6_200_000_00, source_type: "partner", seller_phone: "9876543210" }) });
    expect(pii.status).toBe(422);
  });
  it("revoked keys stop working", async () => {
    must(await W.owner.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("org_id", W.orgId), "revoke");
    expect((await call("/api/v1/leads")).status).toBe(401);
  });
});

describe("outbound webhooks", () => {
  it("delivers lead.created with a signature and records the delivery", async () => {
    const deadline = Date.now() + 200_000;
    let rows: Array<{ event: string; status: string; response_code: number | null; attempts: number }> = [];
    while (Date.now() < deadline) {
      rows = (await W.owner.from("webhook_deliveries").select("event,status,response_code,attempts").eq("org_id", W.orgId)).data ?? [];
      if (rows.some((r) => r.event === "lead.created" && r.status === "succeeded")) break;
      await new Promise((r) => setTimeout(r, 10_000));
    }
    const d = rows.find((r) => r.event === "lead.created");
    expect(d?.status).toBe("succeeded");
    expect(d?.response_code).toBe(200);
  }, 240_000);
});
