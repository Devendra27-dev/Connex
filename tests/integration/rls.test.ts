// AC2 / AC35: a user in org A can never read or write org B data. The table list is derived from the
// migrations (every `create table public.*`), so a new table without coverage fails this test.
// AC3: agents only see their own leads; agents cannot export / see team reports.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addMember, admin, anon, makeWorkspace, must, stageId, testPhone, uid } from "./helpers";

const migrations = fs.readdirSync("supabase/migrations").map((f) => fs.readFileSync(path.join("supabase/migrations", f), "utf8")).join("\n");
const ALL_TABLES = [...migrations.matchAll(/create table public\.(\w+)/g)].map((m) => m[1]);
// Tables that are not tenant-scoped (platform or global config) and are covered separately below.
const NON_TENANT = ["profiles", "platform_admins", "role_permissions", "rate_limits", "demo_requests", "takedown_requests"];
const TENANT_TABLES = ALL_TABLES.filter((t) => !NON_TENANT.includes(t));

let adminSb: SupabaseClient;
let A: Awaited<ReturnType<typeof makeWorkspace>>;
let B: Awaited<ReturnType<typeof makeWorkspace>>;
const rowsA: Record<string, Record<string, unknown>> = {};

async function firstRow(sb: SupabaseClient, table: string, orgId: string) {
  const col = table === "orgs" ? "id" : "org_id";
  const { data, error } = await sb.from(table).select("*").eq(col, orgId).limit(1);
  if (error) throw new Error(`${table}: ${error.message}`);
  return (data?.[0] as Record<string, unknown>) ?? null;
}

beforeAll(async () => {
  adminSb = await admin();
  A = await makeWorkspace(adminSb, "A");
  B = await makeWorkspace(adminSb, "B");
  const sb = A.owner;
  const org = A.orgId;
  // populate every tenant table in org A through normal app paths
  must(await sb.from("webhooks").insert({ org_id: org, url: "https://example.invalid/hook" }), "webhook");
  const [loc] = must(await sb.from("locations").insert({ org_id: org, name: "Gangapur Road" }).select("id"), "loc") as Array<{ id: string }>;
  const [ag] = must(await sb.from("agencies").insert({ org_id: org, name: "CityScape Properties" }).select("id"), "agency") as Array<{ id: string }>;
  must(await sb.from("rival_listings").insert({ org_id: org, agency_id: ag.id, property_type: "apartment", bhk: "2", location_id: loc.id, price: 5_000_000_00, observed_at: new Date().toISOString().slice(0, 10), source_type: "own_observation" }), "rival");
  const leadId = uid();
  must(await sb.from("leads").insert({ id: leadId, org_id: org, name: "Test Lead", phone_e164: testPhone(), stage_id: await stageId(sb, org, "new"), owner_id: A.ownerId }), "lead");
  must(await sb.rpc("log_contact_event", { p_id: uid(), p_lead_id: leadId, p_channel: "call", p_outcome: "connected", p_next_followup_at: new Date(Date.now() + 3600e3).toISOString() }), "event");
  must(await sb.from("site_visits").insert({ org_id: org, lead_id: leadId, property_text: "Flat 2B", scheduled_at: new Date(Date.now() + 86400e3).toISOString() }), "visit");
  must(await sb.from("consents").insert({ org_id: org, lead_id: leadId, channel: "call" }), "consent");
  must(await sb.from("quotes").insert({ org_id: org, lead_id: leadId, property_type: "apartment", quoted: 5_100_000_00 }), "quote");
  must(await sb.from("saved_views").insert({ org_id: org, user_id: A.ownerId, name: "Mine", filters: {} }), "view");
  must(await sb.from("imports").insert({ org_id: org, created_by: A.ownerId, filename: "x.csv" }), "import");
  const [imp] = must(await sb.from("imports").select("id").eq("org_id", org), "imp") as Array<{ id: string }>;
  must(await sb.rpc("commit_import", { p_import_id: imp.id, p_rows: [{ row_number: 2, action: "create", name: "X", phone_e164: "bad" }] }), "import row");
  must(await sb.rpc("create_api_key", { p_org: org, p_name: "test" }), "api key");
  must(await sb.rpc("request_data_action", { p_org: org, p_type: "export", p_subject: null }), "data request");
  must(await sb.from("push_subscriptions").insert({ org_id: org, user_id: A.ownerId, endpoint: `https://push.example.invalid/${uid()}`, p256dh: "k", auth: "a" }), "push");
  const agent = await addMember(sb, org, "agent", "A");
  must(await sb.from("leads").update({ owner_id: agent.userId }).eq("id", leadId), "assign"); // creates a notification for the agent
  must(await adminSb.rpc("admin_add_payment", { p_org: org, p: { paid_on: "2026-11-01", amount: 100000, currency: "INR" } }), "payment");
  must(await adminSb.rpc("admin_update_org", { p_org: org, p: { internal_notes: "secret note" } }), "notes");

  for (const t of TENANT_TABLES) {
    const viewer = t === "notifications" ? agent.sb : sb;
    const row = ["org_admin", "payments_log"].includes(t) ? { org_id: org } : await firstRow(viewer, t, org);
    if (row) rowsA[t] = row;
  }
}, 240_000);

afterAll(async () => {
  for (const w of [A, B]) if (w) await adminSb.rpc("admin_delete_demo_org", { p_org: w.orgId });
}, 120_000);

describe("cross-tenant isolation (every table)", () => {
  it("covers every tenant table with real data in org A", () => {
    const missing = TENANT_TABLES.filter((t) => !rowsA[t] && !["digests"].includes(t));
    expect(missing).toEqual([]);
    expect(TENANT_TABLES.length).toBeGreaterThanOrEqual(30);
  });

  it.each(TENANT_TABLES)("%s: org B cannot select, insert, update or delete org A rows", async (t) => {
    const col = t === "orgs" ? "id" : "org_id";
    const sb = B.owner;
    // SELECT
    const sel = await sb.from(t).select("*").eq(col, A.orgId);
    expect(sel.data ?? []).toHaveLength(0);
    const row = rowsA[t];
    if (!row) return; // digests: nothing to target, select check above still applies
    // INSERT a copy of A's row (new id where there is one)
    const copy = { ...row };
    if ("id" in copy && typeof copy.id === "string") copy.id = uid();
    if (t === "orgs") delete copy.id;
    for (const k of ["search", "created_at", "updated_at"]) delete copy[k];
    if (t !== "orgs") copy.org_id = A.orgId;
    const ins = await sb.from(t).insert(copy).select();
    expect(ins.error, `${t} insert should be rejected`).not.toBeNull();
    // UPDATE
    const upd = await sb.from(t).update({ [col]: A.orgId }).eq(col, A.orgId).select();
    expect(upd.data ?? []).toHaveLength(0);
    // DELETE
    const del = await sb.from(t).delete().eq(col, A.orgId).select();
    expect(del.data ?? []).toHaveLength(0);
  });

  it("org A data is unchanged after B's attempts", async () => {
    for (const t of TENANT_TABLES.filter((x) => !["org_admin", "payments_log", "notifications", "digests"].includes(x))) {
      const r = await A.owner.from(t).select("*", { count: "exact", head: true }).eq(t === "orgs" ? "id" : "org_id", A.orgId);
      expect(r.error, t).toBeNull();
      expect(r.count, t).toBeGreaterThan(0);
    }
  });

  it("anonymous callers read nothing", async () => {
    const a = anon();
    for (const t of ALL_TABLES) {
      const r = await a.from(t).select("*").limit(1);
      expect(r.data ?? [], t).toHaveLength(0);
    }
  });

  it("admin-only tables are invisible even to the workspace owner", async () => {
    for (const t of ["org_admin", "payments_log", "demo_requests", "takedown_requests", "rate_limits"]) {
      const r = await A.owner.from(t).select("*").limit(1);
      expect(r.data ?? [], t).toHaveLength(0);
    }
  });

  it("RPCs refuse cross-tenant access", async () => {
    const sb = B.owner;
    expect((await sb.rpc("today_feed", { p_org: A.orgId, p_scope: "team" })).error).not.toBeNull();
    expect((await sb.rpc("export_workspace", { p_org: A.orgId })).error).not.toBeNull();
    expect((await sb.rpc("create_member", { p_org: A.orgId, p_email: "x@y.test", p_name: "Evil", p_role: "owner", p_temp_password: "aaaaaaaaaaaa" })).error).not.toBeNull();
    const leads = await sb.rpc("search_leads", { p_org: A.orgId, p_f: {} });
    expect((leads.data as { total: number } | null)?.total ?? 0).toBe(0);
    expect((await sb.rpc("admin_stats")).error).not.toBeNull();
    const ev = await sb.rpc("log_contact_event", { p_id: uid(), p_lead_id: rowsA.leads.id, p_channel: "call", p_outcome: "connected" });
    expect(ev.error).not.toBeNull();
  });

  it("the contact ledger is append-only, even for the owner", async () => {
    const ev = rowsA.contact_events;
    const upd = await A.owner.from("contact_events").update({ note: "tampered" }).eq("id", ev.id as string).select();
    expect(upd.error ?? (upd.data?.length === 0 ? "no rows" : null)).toBeTruthy();
    const del = await A.owner.from("contact_events").delete().eq("id", ev.id as string).select();
    expect(del.error ?? (del.data?.length === 0 ? "no rows" : null)).toBeTruthy();
    const still = await A.owner.from("contact_events").select("note").eq("id", ev.id as string).single();
    expect(still.data?.note).toBeNull();
  });
});

describe("role scoping inside one workspace (AC3)", () => {
  it("agents see only their own leads and cannot export or view team reports", async () => {
    const a1 = await addMember(A.owner, A.orgId, "agent", "scope1");
    const a2 = await addMember(A.owner, A.orgId, "agent", "scope2");
    const st = await stageId(A.owner, A.orgId, "new");
    const l1 = uid();
    const l2 = uid();
    must(await A.owner.from("leads").insert([
      { id: l1, org_id: A.orgId, name: "Agent One Lead", phone_e164: testPhone(), stage_id: st, owner_id: a1.userId },
      { id: l2, org_id: A.orgId, name: "Agent Two Lead", phone_e164: testPhone(), stage_id: st, owner_id: a2.userId },
    ]), "leads");
    const seen = must(await a1.sb.from("leads").select("id").eq("org_id", A.orgId), "sel") as Array<{ id: string }>;
    expect(seen.map((x) => x.id)).toContain(l1);
    expect(seen.map((x) => x.id)).not.toContain(l2);
    expect((await a1.sb.from("leads").update({ name: "hijack" }).eq("id", l2).select()).data ?? []).toHaveLength(0);
    expect((await a1.sb.from("leads").update({ owner_id: a1.userId }).eq("id", l2).select()).data ?? []).toHaveLength(0);
    expect((await a1.sb.rpc("log_export", { p_org: A.orgId, p_kind: "leads", p_rows: 1 })).error).not.toBeNull();
    expect((await a1.sb.rpc("report_leaderboard", { p_org: A.orgId, p_from: "2026-01-01", p_to: "2027-01-01" })).error).not.toBeNull();
    expect((await a1.sb.rpc("export_workspace", { p_org: A.orgId })).error).not.toBeNull();
    // agent cannot reassign their own lead to someone else
    const re = await a1.sb.from("leads").update({ owner_id: a2.userId }).eq("id", l1).select();
    expect(re.error).not.toBeNull();
    // manager sees both
    const m = await addMember(A.owner, A.orgId, "manager", "scope");
    const ms = must(await m.sb.from("leads").select("id").in("id", [l1, l2]), "mgr") as Array<{ id: string }>;
    expect(ms).toHaveLength(2);
    // manager cannot change settings or roles
    expect((await m.sb.from("orgs").update({ name: "Renamed" }).eq("id", A.orgId).select()).data ?? []).toHaveLength(0);
    expect((await m.sb.from("memberships").update({ role: "owner" }).eq("user_id", a1.userId).select()).data ?? []).toHaveLength(0);
  });
});
