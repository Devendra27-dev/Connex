import { describe, expect, it } from "vitest";
import { funnel, visitToClose, leak, sources, responseTime, contactGap, leaderboardRow, type RLead, type RStage, type RHistory } from "@/lib/reports";

const stages: RStage[] = [
  { id: "new", key: "new", kind: "open", position: 1 }, { id: "con", key: "contacted", kind: "open", position: 2 },
  { id: "sv", key: "site_visit", kind: "open", position: 3 }, { id: "neg", key: "negotiation", kind: "open", position: 4 },
  { id: "won", key: "won", kind: "won", position: 5 }, { id: "lost", key: "lost", kind: "lost", position: 6 }, { id: "dor", key: "dormant", kind: "dormant", position: 7 },
];
const L = (id: string, stage: string, created: string, extra: Partial<RLead> = {}): RLead => ({
  id, created_at: created, stage_id: stage, owner_id: "u1", source_id: "s1", first_response_at: null, last_contacted_at: null,
  won_at: null, lost_reason_id: null, deleted_at: null, duplicate_of: null, is_invalid: false, ...extra,
});
const FROM = "2026-11-01T00:00:00Z", TO = "2026-12-01T00:00:00Z";
const leads: RLead[] = [
  L("a", "won", "2026-11-02T10:00:00Z", { first_response_at: "2026-11-02T10:30:00Z", won_at: "2026-11-20" }),
  L("b", "lost", "2026-11-03T10:00:00Z", { first_response_at: "2026-11-03T13:00:00Z", lost_reason_id: "price", source_id: "s2" }),
  L("c", "sv", "2026-11-04T10:00:00Z", { first_response_at: "2026-11-04T10:10:00Z", last_contacted_at: "2026-11-04T10:10:00Z" }),
  L("d", "new", "2026-11-05T10:00:00Z"),
  L("e", "new", "2026-10-01T10:00:00Z"), // outside cohort
  L("f", "new", "2026-11-06T10:00:00Z", { deleted_at: "2026-11-07T00:00:00Z" }), // deleted
];
const h = (id: number, lead: string, from: string | null, to: string, at: string): RHistory => ({ id, lead_id: lead, from_stage_id: from, to_stage_id: to, changed_at: at });
const history: RHistory[] = [
  h(1, "a", null, "new", "2026-11-02T10:00:00Z"), h(2, "a", "new", "con", "2026-11-02T10:30:00Z"), h(3, "a", "con", "sv", "2026-11-05T00:00:00Z"), h(4, "a", "sv", "neg", "2026-11-10T00:00:00Z"), h(5, "a", "neg", "won", "2026-11-20T00:00:00Z"),
  h(6, "b", null, "new", "2026-11-03T10:00:00Z"), h(7, "b", "new", "con", "2026-11-03T13:00:00Z"), h(8, "b", "con", "lost", "2026-11-15T00:00:00Z"),
  h(9, "c", null, "new", "2026-11-04T10:00:00Z"), h(10, "c", "new", "con", "2026-11-04T10:10:00Z"), h(11, "c", "con", "sv", "2026-11-06T00:00:00Z"),
  h(12, "d", null, "new", "2026-11-05T10:00:00Z"),
];
const visits = [{ lead_id: "a", status: "visited", agent_id: "u1", scheduled_at: "2026-11-06T05:00:00Z" }, { lead_id: "c", status: "visited", agent_id: "u1", scheduled_at: "2026-11-07T05:00:00Z" }, { lead_id: "b", status: "no_show", agent_id: "u1", scheduled_at: "2026-11-08T05:00:00Z" }];

describe("report formulas (docs/REPORTS.md)", () => {
  it("funnel: share of cohort that ever reached each stage", () => {
    const f = funnel(leads, stages, history, FROM, TO);
    expect(f.cohort).toBe(4);
    const by = Object.fromEntries(f.stages.map((s) => [s.stage_id, s]));
    expect(by.new).toMatchObject({ reached: 4, pct: 100 });
    expect(by.con).toMatchObject({ reached: 3, pct: 75 });
    expect(by.sv).toMatchObject({ reached: 2, pct: 50 });
    expect(by.won).toMatchObject({ reached: 1, pct: 25 });
  });
  it("visit-to-close", () => expect(visitToClose(leads, stages, visits, FROM, TO)).toEqual({ visited: 2, won: 1, rate: 50 }));
  it("leak: last open stage before Lost + reasons", () => {
    const l = leak(leads, stages, history, FROM, TO);
    expect(l).toMatchObject({ total: 1, lost: 1, dormant: 0 });
    expect(l.byStage.get("con")).toBe(1);
    expect(l.reasons.get("price")).toBe(1);
  });
  it("sources", () => {
    const s = sources(leads, stages, visits, FROM, TO);
    expect(s.find((x) => x.source_id === "s1")).toMatchObject({ leads: 3, contacted: 2, contacted_pct: 66.7, visits: 2, won: 1, win_rate: 33.3 });
    expect(s.find((x) => x.source_id === "s2")).toMatchObject({ leads: 1, won: 0, visits: 0 });
  });
  it("response time median / p90 in minutes", () => {
    expect(responseTime(leads, FROM, TO)).toEqual({ cohort: 4, responded: 3, no_response: 1, median_min: 30, p90_min: 150 });
  });
  it("contact gap", () => {
    expect(contactGap(leads, stages, 2, new Date("2026-11-25T00:00:00Z"))).toEqual({ open: 3, gap: 2, pct: 66.7 });
  });
  it("leaderboard row", () => {
    const events = [{ user_id: "u1", channel: "call", occurred_at: "2026-11-02T10:30:00Z" }, { user_id: "u1", channel: "note", occurred_at: "2026-11-02T11:00:00Z" }];
    expect(leaderboardRow("u1", leads, stages, events, visits, 2, FROM, TO)).toEqual({ leads: 4, contacts: 1, within_sla_pct: 50, visits: 2, won: 1, median_first_response_min: 30 });
  });
});
