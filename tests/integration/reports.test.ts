// AC20: every report RPC reconciles exactly with the reference formulas over the raw rows (seeded demo data).
import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { login, must } from "./helpers";
import { contactGap, funnel, leak, leaderboardRow, responseTime, sources, visitToClose, type RHistory, type RLead, type RStage, type RVisit, type REvent } from "@/lib/reports";

let sb: SupabaseClient;
let org: string;
let data: { leads: RLead[]; stages: RStage[]; history: RHistory[]; visits: RVisit[]; events: REvent[]; members: string[]; sla: number };

async function all<T>(q: () => ReturnType<SupabaseClient["from"]>["select"], table: string, cols: string): Promise<T[]> {
  void q;
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: rows, error } = await sb.from(table).select(cols).eq("org_id", org).range(from, from + 999);
    if (error) throw error;
    out.push(...(rows as T[]));
    if (!rows || rows.length < 1000) break;
  }
  return out;
}

beforeAll(async () => {
  sb = await login("owner@demo-realty.test", process.env.DEMO_PASSWORD || "Demo-Connex-2026");
  const ws = must(await sb.rpc("my_workspaces"), "ws") as { workspaces: Array<{ org_id: string; name: string; settings: { sla_hours: number } }> };
  const w = ws.workspaces.find((x) => x.name === "Demo Realty, Nashik")!;
  org = w.org_id;
  const noop = (() => undefined) as never;
  const [leads, stages, history, visits, events, members] = await Promise.all([
    all<RLead>(noop, "leads", "id,created_at,stage_id,owner_id,source_id,first_response_at,last_contacted_at,won_at,lost_reason_id,deleted_at,duplicate_of,is_invalid"),
    all<RStage>(noop, "pipeline_stages", "id,key,kind,position"),
    all<RHistory>(noop, "stage_history", "id,lead_id,from_stage_id,to_stage_id,changed_at"),
    all<RVisit>(noop, "site_visits", "lead_id,status,agent_id,scheduled_at"),
    all<REvent>(noop, "contact_events", "user_id,channel,occurred_at"),
    all<{ user_id: string; status: string }>(noop, "memberships", "user_id,status"),
  ]);
  data = { leads, stages, history, visits, events, members: members.filter((m) => m.status === "active").map((m) => m.user_id), sla: w.settings.sla_hours ?? 2 };
}, 120_000);

const RANGES = [
  [new Date(Date.now() - 30 * 86400e3).toISOString(), new Date(Date.now() + 86400e3).toISOString()],
  [new Date(Date.now() - 90 * 86400e3).toISOString(), new Date(Date.now() - 20 * 86400e3).toISOString()],
] as const;
const args = (from: string, to: string) => ({ p_org: org, p_from: from, p_to: to });

describe.each(RANGES)("reports reconcile for %s → %s", (from, to) => {
  it("funnel", async () => {
    const sql = must(await sb.rpc("report_funnel", args(from, to)), "f") as { cohort: number; stages: Array<{ stage_id: string; reached: number; pct: number | null }> };
    const ref = funnel(data.leads, data.stages, data.history, from, to);
    expect(sql.cohort).toBe(ref.cohort);
    expect(sql.stages.map((s) => [s.stage_id, s.reached, s.pct])).toEqual(ref.stages.map((s) => [s.stage_id, s.reached, s.pct]));
    expect(ref.cohort).toBeGreaterThan(0);
  });
  it("visit-to-close", async () => {
    const sql = must(await sb.rpc("report_visit_to_close", args(from, to)), "v");
    expect(sql).toEqual(visitToClose(data.leads, data.stages, data.visits, from, to));
  });
  it("leak", async () => {
    const sql = must(await sb.rpc("report_leak", args(from, to)), "l") as { total: number; lost: number; dormant: number; by_stage: Array<{ stage_id: string; count: number }>; reasons: Array<{ reason_id: string; count: number }> };
    const ref = leak(data.leads, data.stages, data.history, from, to);
    expect([sql.total, sql.lost, sql.dormant]).toEqual([ref.total, ref.lost, ref.dormant]);
    for (const s of sql.by_stage) expect(s.count).toBe(ref.byStage.get(s.stage_id) ?? 0);
    for (const r of sql.reasons) expect(r.count).toBe(ref.reasons.get(r.reason_id));
  });
  it("sources", async () => {
    const sql = must(await sb.rpc("report_sources", args(from, to)), "s") as Array<Record<string, unknown>>;
    const ref = sources(data.leads, data.stages, data.visits, from, to);
    expect(sql.length).toBe(ref.length);
    for (const r of ref) {
      const s = sql.find((x) => x.source_id === r.source_id)!;
      expect([s.leads, s.contacted, Number(s.contacted_pct), s.visits, s.won, Number(s.win_rate)]).toEqual([r.leads, r.contacted, r.contacted_pct, r.visits, r.won, r.win_rate]);
    }
  });
  it("response time", async () => {
    const sql = must(await sb.rpc("report_response_time", args(from, to)), "r") as Record<string, unknown>;
    const ref = responseTime(data.leads, from, to);
    expect([sql.cohort, sql.responded, sql.no_response, sql.median_min === null ? null : Number(sql.median_min), sql.p90_min === null ? null : Number(sql.p90_min)])
      .toEqual([ref.cohort, ref.responded, ref.no_response, ref.median_min, ref.p90_min]);
  });
  it("leaderboard", async () => {
    const sql = must(await sb.rpc("report_leaderboard", args(from, to)), "lb") as Array<Record<string, unknown>>;
    for (const row of sql) {
      const ref = leaderboardRow(row.user_id as string, data.leads, data.stages, data.events, data.visits, data.sla, from, to);
      expect({ leads: row.leads, contacts: row.contacts, within_sla_pct: row.within_sla_pct === null ? null : Number(row.within_sla_pct), visits: row.visits, won: row.won,
        median_first_response_min: row.median_first_response_min === null ? null : Number(row.median_first_response_min) }).toEqual(ref);
    }
  });
});

describe("contact gap (now)", () => {
  it("overall matches", async () => {
    const sql = must(await sb.rpc("report_contact_gap", args(RANGES[0][0], RANGES[0][1])), "g") as { overall: { open: number; gap: number } };
    const ref = contactGap(data.leads, data.stages, data.sla);
    expect(sql.overall).toEqual({ open: ref.open, gap: ref.gap });
  });
});
