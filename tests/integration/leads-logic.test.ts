// AC7, AC8, AC11, AC12, AC21, AC36 at the database level.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, makeWorkspace, must, stageId, testPhone, uid } from "./helpers";

let adminSb: SupabaseClient;
let W: Awaited<ReturnType<typeof makeWorkspace>>;
const H = 3600e3;
const D = 86400e3;

async function newLead(createdAgoMs: number, extra: Record<string, unknown> = {}) {
  const id = uid();
  must(await W.owner.from("leads").insert({ id, org_id: W.orgId, name: `Lead ${id.slice(0, 4)}`, phone_e164: testPhone(), stage_id: await stageId(W.owner, W.orgId, "new"), owner_id: W.ownerId, created_at: new Date(Date.now() - createdAgoMs).toISOString(), ...extra }), "lead");
  return id;
}
const count = async (f: Record<string, unknown>) => Number(must(await W.owner.rpc("count_leads", { p_org: W.orgId, p_f: f }), "count"));

beforeAll(async () => {
  adminSb = await admin();
  W = await makeWorkspace(adminSb, "logic");
}, 120_000);
afterAll(async () => { if (W) await adminSb.rpc("admin_delete_demo_org", { p_org: W.orgId }); }, 120_000);

describe("SLA / not-contacted queue (AC11, AC12)", () => {
  it("a new lead is 'awaiting' inside the SLA and 'not contacted' after it; logging clears it", async () => {
    const fresh = await newLead(30 * 60e3);
    const late = await newLead(3 * H);
    const nc = (must(await W.owner.rpc("search_leads", { p_org: W.orgId, p_f: { view: "not_contacted" } }), "s") as { rows: Array<{ id: string }> }).rows.map((r) => r.id);
    expect(nc).toContain(late);
    expect(nc).not.toContain(fresh);
    const aw = (must(await W.owner.rpc("search_leads", { p_org: W.orgId, p_f: { view: "awaiting_contact" } }), "s") as { rows: Array<{ id: string }> }).rows.map((r) => r.id);
    expect(aw).toContain(fresh);

    const at = new Date(Date.now() - 10 * 60e3).toISOString();
    const ev = uid();
    must(await W.owner.rpc("log_contact_event", { p_id: ev, p_lead_id: late, p_channel: "call", p_outcome: "no_answer", p_occurred_at: at }), "log");
    const l = must(await W.owner.from("leads").select("first_response_at,last_contacted_at,stage_id").eq("id", late).single(), "l") as { first_response_at: string; last_contacted_at: string; stage_id: string };
    expect(new Date(l.first_response_at).toISOString()).toBe(at);
    expect(new Date(l.last_contacted_at).toISOString()).toBe(at);
    expect(l.stage_id).toBe(await stageId(W.owner, W.orgId, "contacted"));
    const after = (must(await W.owner.rpc("search_leads", { p_org: W.orgId, p_f: { view: "not_contacted" } }), "s") as { rows: Array<{ id: string }> }).rows.map((r) => r.id);
    expect(after).not.toContain(late);
    // a note is not a contact
    must(await W.owner.rpc("log_contact_event", { p_id: uid(), p_lead_id: fresh, p_channel: "note", p_note: "just a note" }), "note");
    const f2 = must(await W.owner.from("leads").select("first_response_at").eq("id", fresh).single(), "f") as { first_response_at: string | null };
    expect(f2.first_response_at).toBeNull();
  });

  it("log_contact_event is idempotent on the client id (AC36)", async () => {
    const lead = await newLead(5 * H);
    const id = uid();
    const a = must(await W.owner.rpc("log_contact_event", { p_id: id, p_lead_id: lead, p_channel: "call", p_outcome: "connected", p_next_followup_at: new Date(Date.now() + H).toISOString() }), "a") as { duplicate: boolean };
    const b = must(await W.owner.rpc("log_contact_event", { p_id: id, p_lead_id: lead, p_channel: "call", p_outcome: "connected", p_next_followup_at: new Date(Date.now() + H).toISOString() }), "b") as { duplicate: boolean };
    expect(a.duplicate).toBe(false);
    expect(b.duplicate).toBe(true);
    const n = await W.owner.from("contact_events").select("id", { count: "exact", head: true }).eq("lead_id", lead);
    expect(n.count).toBe(1);
    const t = await W.owner.from("tasks").select("id", { count: "exact", head: true }).eq("lead_id", lead).eq("status", "open");
    expect(t.count).toBe(1);
  });
});

describe("stage rules (AC7)", () => {
  it("Won needs price, type, location and date; Lost needs a reason; history is written", async () => {
    const lead = await newLead(D);
    const won = await stageId(W.owner, W.orgId, "won");
    const lost = await stageId(W.owner, W.orgId, "lost");
    expect((await W.owner.rpc("change_stage", { p_lead_id: lead, p_stage_id: won, p_payload: {} })).error?.message).toMatch(/Closing details required/);
    expect((await W.owner.rpc("change_stage", { p_lead_id: lead, p_stage_id: lost, p_payload: {} })).error?.message).toMatch(/lost reason/i);
    expect((await W.owner.from("leads").update({ stage_id: won }).eq("id", lead)).error?.message).toMatch(/Closing details required/);
    const [loc] = must(await W.owner.from("locations").insert({ org_id: W.orgId, name: `Pocket ${uid().slice(0, 4)}` }).select("id"), "loc") as Array<{ id: string }>;
    must(await W.owner.rpc("change_stage", { p_lead_id: lead, p_stage_id: won, p_payload: { won_price: 9_000_000_00, won_property_type: "apartment", won_location_id: loc.id, won_at: "2026-11-20", reason: "test" } }), "won");
    const hist = must(await W.owner.from("stage_history").select("from_stage_id,to_stage_id,reason").eq("lead_id", lead).order("changed_at"), "h") as Array<{ to_stage_id: string; reason: string | null }>;
    expect(hist.map((h) => h.to_stage_id)).toEqual([await stageId(W.owner, W.orgId, "new"), won]);
    expect(hist[1].reason).toBe("test");
  });

  it("stale updated_at is rejected (concurrent edit)", async () => {
    const lead = await newLead(D);
    const r = await W.owner.rpc("change_stage", { p_lead_id: lead, p_stage_id: await stageId(W.owner, W.orgId, "contacted"), p_payload: {}, p_expected_updated_at: "2000-01-01T00:00:00Z" });
    expect(r.error?.message).toMatch(/changed, reload/);
  });
});

describe("dormant (AC8)", () => {
  it("open lead with no contact for 30+ days is a revival candidate; dormant stage always is", async () => {
    const quiet = await newLead(40 * D);
    const recent = await newLead(2 * D);
    const ids = (must(await W.owner.rpc("search_leads", { p_org: W.orgId, p_f: { view: "dormant" }, p_limit: 500 }), "s") as { rows: Array<{ id: string }> }).rows.map((r) => r.id);
    expect(ids).toContain(quiet);
    expect(ids).not.toContain(recent);
    must(await W.owner.rpc("change_stage", { p_lead_id: recent, p_stage_id: await stageId(W.owner, W.orgId, "dormant"), p_payload: { revive_at: "2027-01-10" } }), "dormant");
    const ids2 = (must(await W.owner.rpc("search_leads", { p_org: W.orgId, p_f: { view: "dormant" }, p_limit: 500 }), "s") as { rows: Array<{ id: string }> }).rows.map((r) => r.id);
    expect(ids2).toContain(recent);
    const l = must(await W.owner.from("leads").select("dormant_since,revive_at").eq("id", recent).single(), "l") as { dormant_since: string | null; revive_at: string };
    expect(l.dormant_since).not.toBeNull();
    expect(l.revive_at).toBe("2027-01-10");
  });
});

describe("dashboard KPIs equal list counts (AC21, AC11)", () => {
  it("every KPI matches the Leads filter with the same definition", async () => {
    await newLead(2 * H, { is_hot: true });
    const dash = must(await W.owner.rpc("dashboard", { p_org: W.orgId }), "dash") as { kpis: Record<string, number>; pipeline: Array<{ stage_id: string; count: number }> };
    const list = async (f: Record<string, unknown>) => (must(await W.owner.rpc("search_leads", { p_org: W.orgId, p_f: f, p_limit: 1 }), "s") as { total: number }).total;
    expect(dash.kpis.total).toBe(await list({}));
    expect(dash.kpis.active).toBe(await list({ view: "active" }));
    expect(dash.kpis.hot).toBe(await list({ view: "hot" }));
    expect(dash.kpis.new_week).toBe(await list({ view: "created_week" }));
    expect(dash.kpis.not_contacted).toBe(await list({ view: "not_contacted" }));
    for (const p of dash.pipeline) expect(p.count).toBe(await count({ stage_ids: [p.stage_id] }));
    const today = must(await W.owner.rpc("today_feed", { p_org: W.orgId, p_scope: "team" }), "today") as { not_contacted_count: number };
    expect(today.not_contacted_count).toBe(dash.kpis.not_contacted);
  });
});
