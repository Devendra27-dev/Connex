// Idempotent demo seed: deletes and recreates the "Demo Realty, Nashik" workspace (is_demo = true).
// Runs entirely through the public API as real users, so RLS and RPC rules apply to seeding too.
// Usage: npm run seed   (needs SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD, DEMO_PASSWORD in .env.local)
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

config({ path: ".env.local" });
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "Demo-Connex-2026";
const ORG_NAME = "Demo Realty, Nashik";

if (!URL || !ANON || !process.env.SUPER_ADMIN_EMAIL || !process.env.SUPER_ADMIN_PASSWORD) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL / ANON key / SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD in .env.local");
  process.exit(1);
}

// deterministic PRNG so the dataset is reproducible
let seed = 20261125;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
const DAY = 86_400_000;
const HOUR = 3_600_000;
const L = (lakh: number) => Math.round(lakh * 100_000) * 100; // lakh rupees -> paise

async function client(email: string, password: string) {
  const sb = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return sb;
}
function must<T>(r: { data: T; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
}

const USERS = {
  owner: { email: "owner@demo-realty.test", name: "Priya Deshmukh", role: "owner" },
  manager: { email: "manager@demo-realty.test", name: "Rahul Kulkarni", role: "manager" },
  ravi: { email: "ravi@demo-realty.test", name: "Ravi Patil", role: "agent" },
  sneha: { email: "sneha@demo-realty.test", name: "Sneha Joshi", role: "agent" },
} as const;

const FIRST = ["Aarav", "Vivaan", "Aditya", "Ananya", "Diya", "Ishaan", "Kavya", "Rohan", "Sanya", "Arjun", "Meera", "Nikhil", "Pooja", "Siddharth", "Tanvi", "Yash", "Neha", "Omkar", "Shruti", "Varun", "Gauri", "Harsh", "Isha", "Kunal", "Manasi", "Pranav", "Rutuja", "Sahil", "Tejas", "Vaishnavi", "Amit", "Bhavna", "Chetan", "Deepa", "Gaurav", "Hemant", "Jyoti", "Ketan", "Lata", "Mohan"];
const LAST = ["Patil", "Deshmukh", "Joshi", "Kulkarni", "Pawar", "Shinde", "Jadhav", "More", "Gaikwad", "Chavan", "Bhosale", "Kale", "Sawant", "Wagh", "Thakur", "Nikam", "Sonawane", "Kadam", "Mahajan", "Bhagat"];
const POCKETS = ["Gangapur Road", "College Road", "Pathardi Phata", "Indira Nagar", "Mumbai Naka", "Nashik Road", "Panchavati"];
const SOURCES = ["99acres", "MagicBricks", "Housing.com", "Facebook/Instagram", "Google", "Walk-in", "Referral", "WhatsApp", "Website form"];

async function main() {
  const t0 = Date.now();
  const admin = await client(process.env.SUPER_ADMIN_EMAIL!, process.env.SUPER_ADMIN_PASSWORD!);
  const orgs = must(await admin.rpc("admin_list_orgs", { p_q: "Demo Realty", p_status: null }), "list orgs") as Array<{ id: string; name: string; is_demo: boolean }>;
  for (const o of orgs.filter((x) => x.is_demo && x.name === ORG_NAME)) {
    must(await admin.rpc("admin_delete_demo_org", { p_org: o.id }), "delete demo");
    console.log("removed previous demo workspace");
  }
  const created = must(await admin.rpc("admin_create_org", {
    p: { name: ORG_NAME, city: "Nashik", country: "IN", timezone: "Asia/Kolkata", currency: "INR", seat_limit: 8, is_demo: true,
         owner_name: USERS.owner.name, owner_email: USERS.owner.email, temp_password: DEMO_PASSWORD, features: { portal_manual_allowed: true } },
  }), "create org") as { org_id: string };
  const orgId = created.org_id;
  console.log("workspace", orgId);

  const owner = await client(USERS.owner.email, DEMO_PASSWORD);
  must(await owner.rpc("complete_onboarding", { p_org: orgId }), "onboarding");
  for (const u of [USERS.manager, USERS.ravi, USERS.sneha]) {
    must(await owner.rpc("create_member", { p_org: orgId, p_email: u.email, p_name: u.name, p_role: u.role, p_temp_password: DEMO_PASSWORD }), `member ${u.email}`);
  }
  must(await owner.from("profiles").update({ name: USERS.owner.name }).eq("id", (await owner.auth.getUser()).data.user!.id), "owner name");
  const sessions: Record<string, SupabaseClient> = { owner };
  for (const k of ["manager", "ravi", "sneha"] as const) sessions[k] = await client(USERS[k].email, DEMO_PASSWORD);
  const ids: Record<string, string> = {};
  for (const [k, s] of Object.entries(sessions)) ids[k] = (await s.auth.getUser()).data.user!.id;

  // reference data
  const locs = must(await owner.from("locations").insert(POCKETS.map((name) => ({ org_id: orgId, name, city: "Nashik" }))).select("id,name"), "locations") as Array<{ id: string; name: string }>;
  const loc = (n: string) => locs.find((l) => l.name === n)!.id;
  const stages = must(await owner.from("pipeline_stages").select("id,key").eq("org_id", orgId), "stages") as Array<{ id: string; key: string }>;
  const st = (k: string) => stages.find((s) => s.key === k)!.id;
  const sources = must(await owner.from("lead_sources").select("id,name").eq("org_id", orgId), "sources") as Array<{ id: string; name: string }>;
  const reasons = must(await owner.from("reasons").select("id,label,kind").eq("org_id", orgId), "reasons") as Array<{ id: string; label: string; kind: string }>;
  const lostReasons = reasons.filter((r) => r.kind === "lost");

  // ---- leads
  const plan: Array<{ stage: string; n: number }> = [
    { stage: "new", n: 26 }, { stage: "contacted", n: 24 }, { stage: "site_visit", n: 18 }, { stage: "negotiation", n: 12 },
    { stage: "won", n: 14 }, { stage: "lost", n: 14 }, { stage: "dormant", n: 12 },
  ];
  const ownersCycle = ["ravi", "sneha", "ravi", "sneha", "manager", "owner"];
  const now = Date.now();
  type L = { id: string; target: string; ownerKey: string; created: number; type: string; bhk: string | null; prefs: string[]; budgetMax: number };
  const leads: L[] = [];
  const rows: Record<string, unknown>[] = [];
  let i = 0;
  for (const p of plan) {
    for (let k = 0; k < p.n; k++, i++) {
      const ownerKey = ownersCycle[i % ownersCycle.length];
      const type = pick(["apartment", "apartment", "apartment", "independent_house", "commercial_shop", "commercial_office"] as const);
      const bhk = type === "apartment" ? pick(["2", "2", "3", "3", "2.5", "1"] as const) : type === "independent_house" ? pick(["3", "4"] as const) : null;
      const min = type === "apartment" ? (bhk === "3" ? int(70, 95) : int(40, 60)) : int(55, 100);
      const max = min + int(8, 35);
      // new leads: mostly recent so the SLA queue is realistic (a few within SLA, most overdue)
      const createdAgo = p.stage === "new" ? (k < 4 ? int(10, 80) * 60_000 : k < 14 ? int(3, 30) * HOUR : int(2, 20) * DAY) : int(3, 58) * DAY + int(0, 20) * HOUR;
      const created = now - createdAgo;
      const prefs = Array.from(new Set([pick(POCKETS.slice(0, 5)), ...(rnd() < 0.4 ? [pick(POCKETS)] : [])])).map(loc);
      const id = randomUUID();
      const phone = `+9190000${String(10000 + i * 7 + int(0, 6)).slice(-5)}`;
      leads.push({ id, target: p.stage, ownerKey, created, type, bhk, prefs, budgetMax: L(max) });
      rows.push({
        id, org_id: orgId, name: `${FIRST[i % FIRST.length]} ${pick(LAST)}`, phone_e164: phone,
        email: rnd() < 0.5 ? `${FIRST[i % FIRST.length].toLowerCase()}.${i}@example.com` : null,
        source_id: ((src) => sources.find((s) => s.name === src)!.id)(pick(SOURCES)), stage_id: st("new"), owner_id: ids[ownerKey],
        is_hot: p.stage === "negotiation" ? rnd() < 0.6 : rnd() < 0.12, purpose: pick(["buy", "buy", "buy", "invest", "rent"] as const),
        property_type: type, bhk, budget_min: L(min), budget_max: L(max), currency: "INR", preferred_location_ids: prefs,
        timeline: pick(["immediate", "1_3_months", "3_6_months", "exploring"] as const), tags: rnd() < 0.2 ? ["loan-needed"] : [],
        notes: rnd() < 0.3 ? pick(["Wants east-facing flat near school.", "Needs covered parking.", "Prefers ready possession.", "Budget flexible for the right society."]) : null,
        created_at: new Date(created).toISOString(),
      });
    }
  }
  must(await owner.from("leads").insert(rows), "insert leads");
  console.log(`leads: ${rows.length}`);

  // consent for ~70%, two withdrawn
  const consentRows = leads.filter(() => rnd() < 0.7).map((l) => ({ org_id: orgId, lead_id: l.id, channel: pick(["call", "whatsapp", "web_form", "in_person"] as const), text_version: 1, given_at: new Date(l.created + 30 * 60_000).toISOString(), evidence: "Seeded" }));
  must(await owner.from("consents").insert(consentRows), "consents");
  const withdrawn = consentRows.slice(0, 2).map((c) => c.lead_id);
  must(await owner.from("consents").update({ withdrawn_at: new Date().toISOString() }).in("lead_id", withdrawn), "withdraw");

  // ---- contact events as the lead's owner (append-only ledger via RPC)
  let events = 0;
  const outcomes = ["connected", "no_answer", "interested", "busy", "callback_requested", "connected"] as const;
  async function logEvent(l: L, at: number, extra: Record<string, unknown> = {}) {
    const s = sessions[l.ownerKey];
    must(await s.rpc("log_contact_event", {
      p_id: randomUUID(), p_lead_id: l.id, p_channel: rnd() < 0.65 ? "call" : "whatsapp", p_outcome: pick(outcomes),
      p_note: rnd() < 0.5 ? pick(["Asked for floor plans.", "Will visit on weekend.", "Comparing with a project on College Road.", "Spouse to decide.", "Needs loan pre-approval first."]) : null,
      p_occurred_at: new Date(at).toISOString(), ...extra,
    }), "log event");
    events++;
  }
  const newWithContact = leads.filter((l) => l.target === "new"); // keep "new" uncontacted -> Not contacted queue
  void newWithContact;
  const progressed = leads.filter((l) => l.target !== "new");
  for (const [idx, l] of progressed.entries()) {
    const first = Math.min(now - 5 * 60_000, l.created + int(10, idx % 5 === 0 ? 300 : 110) * 60_000);
    await logEvent(l, first);
    const extra = l.target === "contacted" ? 0 : int(1, 2);
    for (let e = 0; e < extra; e++) await logEvent(l, Math.min(now - 60_000, first + (e + 1) * int(1, 6) * DAY));
  }
  // a few contacted leads went quiet (>7 days) -> appear in Not contacted
  console.log(`contact events: ${events}`);

  // follow-up tasks: some overdue, some today, some future
  const followTargets = leads.filter((l) => ["contacted", "site_visit", "negotiation"].includes(l.target)).slice(0, 22);
  for (const [n, l] of followTargets.entries()) {
    const due = n % 3 === 0 ? now - int(1, 30) * HOUR : n % 3 === 1 ? now + int(1, 6) * HOUR : now + int(1, 6) * DAY;
    must(await sessions[l.ownerKey].from("tasks").insert({ org_id: orgId, lead_id: l.id, assignee_id: ids[l.ownerKey], type: pick(["call", "whatsapp"] as const), title: `Follow up`, due_at: new Date(due).toISOString(), kind: "followup" }), "task");
  }

  // ---- stage progression
  const visitLeads: L[] = [];
  for (const l of progressed) {
    const s = sessions[l.ownerKey];
    const go = async (key: string, payload: Record<string, unknown> = {}) => must(await s.rpc("change_stage", { p_lead_id: l.id, p_stage_id: st(key), p_payload: payload }), `stage ${key}`);
    if (["site_visit", "negotiation", "won"].includes(l.target) || (l.target === "lost" && rnd() < 0.5)) { await go("site_visit"); visitLeads.push(l); }
    if (["negotiation", "won"].includes(l.target) || (l.target === "lost" && rnd() < 0.3)) await go("negotiation");
    if (l.target === "won") {
      await go("won", { won_price: Math.round(l.budgetMax * (0.9 + rnd() * 0.1) / 10000) * 10000, won_listed_price: l.budgetMax + L(int(2, 8)),
        won_property_type: l.type, won_location_id: l.prefs[0], won_at: new Date(now - int(0, 20) * DAY).toISOString().slice(0, 10), reason: "Seeded close" });
    }
    if (l.target === "lost") await go("lost", { lost_reason_id: pick(lostReasons).id, lost_note: "Seeded" });
    if (l.target === "dormant") await go("dormant", { revive_at: new Date(now + int(10, 40) * DAY).toISOString().slice(0, 10) });
  }

  // ---- site visits (10): visited in the past, plus today/tomorrow upcoming
  const tz = "Asia/Kolkata";
  void tz;
  const props = ["Shree Residency, 2BHK", "Green Valley Heights, 3BHK", "Sai Arcade shop G-4", "Kalpataru Towers, 2BHK", "Panchavati Villas, Row house"];
  for (let v = 0; v < 10 && v < visitLeads.length; v++) {
    const l = visitLeads[v];
    const s = sessions[l.ownerKey];
    const when = v < 3 ? now + (v + 2) * HOUR : v < 5 ? now + DAY + v * HOUR : now - int(2, 25) * DAY;
    const row = must(await s.from("site_visits").insert({ org_id: orgId, lead_id: l.id, property_text: props[v % props.length], location_id: l.prefs[0], scheduled_at: new Date(when).toISOString(), agent_id: ids[l.ownerKey], status: v < 5 ? "confirmed" : "scheduled" }).select("id").single(), "visit") as { id: string };
    if (v >= 5) must(await s.from("site_visits").update({ status: v === 9 ? "no_show" : "visited", outcome_note: v === 9 ? null : "Liked the layout; asked about parking." }).eq("id", row.id), "visit outcome");
  }

  // ---- agencies & 40 rival listings
  const agencies = must(await owner.from("agencies").insert([
    { org_id: orgId, name: "CityScape Properties", city: "Nashik", watched: true, notes: "Strong on Gangapur Road new launches." },
    { org_id: orgId, name: "Nashik Homes Realty", city: "Nashik", watched: true },
    { org_id: orgId, name: "Godavari Realtors", city: "Nashik", watched: true },
    { org_id: orgId, name: "Trimbak Estate Consultants", city: "Nashik", watched: false },
  ]).select("id,name"), "agencies") as Array<{ id: string; name: string }>;
  const kinds = [
    { type: "apartment", bhk: "2", lo: 48, hi: 72, area: [850, 1100] },
    { type: "apartment", bhk: "3", lo: 75, hi: 135, area: [1250, 1700] },
    { type: "commercial_shop", bhk: null, lo: 55, hi: 120, area: [250, 600] },
    { type: "commercial_office", bhk: null, lo: 60, hi: 130, area: [500, 1200] },
    { type: "independent_house", bhk: "3", lo: 85, hi: 135, area: [1500, 2400] },
  ] as const;
  const srcTypes = ["own_observation", "own_observation", "client_provided", "partner", "public_register", "portal_manual"] as const;
  const rivals: Record<string, unknown>[] = [];
  for (let r = 0; r < 40; r++) {
    const k = r < 12 ? kinds[r % 2] : pick(kinds); // dense 2/3BHK apartments so price bands have >=3 entries
    const pocket = r < 12 ? POCKETS[r % 3] : pick(POCKETS.slice(0, 5));
    const daysAgo = r < 28 ? int(0, 25) : int(31, 45);
    const observed = new Date(now - daysAgo * DAY);
    const createdAt = new Date(Math.min(now, observed.getTime() + int(1, 10) * HOUR)).toISOString();
    const st2 = srcTypes[r % srcTypes.length];
    rivals.push({
      org_id: orgId, agency_id: agencies[r % agencies.length].id, property_type: k.type, bhk: k.bhk, area_sqft: int(k.area[0], k.area[1]),
      location_id: loc(pocket), price: L(int(k.lo, k.hi) + (rnd() < 0.5 ? 0.5 : 0)), currency: "INR",
      observed_at: observed.toISOString().slice(0, 10), source_type: st2 === "portal_manual" ? "own_observation" : st2,
      source_note: pick(["Hoarding on main road", "Broker WhatsApp circular", "Seen during site visit", "Buyer shared quote", "RERA project page", null]),
      created_at: createdAt, updated_at: createdAt, verified_at: r % 4 === 0 ? createdAt : null, verified_by: r % 4 === 0 ? ids.manager : null,
    });
  }
  must(await sessions.manager.from("rival_listings").insert(rivals), "rivals");
  console.log("rival listings: 40");

  // notifications sample for owner
  console.log(`\nSeed complete in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(`Demo users (password from DEMO_PASSWORD in .env.local):`);
  for (const u of Object.values(USERS)) console.log(`  ${u.role.padEnd(8)} ${u.email}`);
}

main().catch((e) => {
  console.error("SEED FAILED:", e.message, e.stack?.split("\n").slice(1, 3).join(" | "));
  process.exit(1);
});
