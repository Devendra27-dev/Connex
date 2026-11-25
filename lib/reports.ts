// Reference implementations of every report formula (docs/REPORTS.md). The SQL report functions must
// produce the same numbers; tests/integration/reports.test.ts reconciles them on real data.
import { percentile } from "./stats";

export type RLead = {
  id: string; created_at: string; stage_id: string; owner_id: string | null; source_id: string | null;
  first_response_at: string | null; last_contacted_at: string | null; won_at: string | null; lost_reason_id: string | null;
  deleted_at: string | null; duplicate_of: string | null; is_invalid: boolean;
};
export type RStage = { id: string; key: string; kind: string; position: number };
export type RHistory = { lead_id: string; from_stage_id: string | null; to_stage_id: string; changed_at: string; id: number };
export type RVisit = { lead_id: string; status: string; agent_id: string | null; scheduled_at: string };
export type REvent = { user_id: string | null; channel: string; occurred_at: string };

const t = (s: string) => new Date(s).getTime();
const inRange = (s: string, from: string, to: string) => t(s) >= t(from) && t(s) < t(to);
const dateOnly = (s: string) => s.slice(0, 10);

/** Cohort = non-deleted, non-duplicate leads created in [from, to). */
export function cohort(leads: RLead[], from: string, to: string, owner?: string) {
  return leads.filter((l) => !l.deleted_at && !l.duplicate_of && inRange(l.created_at, from, to) && (!owner || l.owner_id === owner));
}

/** Funnel: % of the cohort that EVER reached each stage (via stage history). */
export function funnel(leads: RLead[], stages: RStage[], history: RHistory[], from: string, to: string) {
  const c = new Set(cohort(leads, from, to).map((l) => l.id));
  return {
    cohort: c.size,
    stages: [...stages].sort((a, b) => a.position - b.position).map((s) => {
      const reached = new Set(history.filter((h) => h.to_stage_id === s.id && c.has(h.lead_id)).map((h) => h.lead_id)).size;
      return { stage_id: s.id, reached, pct: c.size ? Math.round((1000 * reached) / c.size) / 10 : null };
    }),
  };
}

/** Visit-to-close: of cohort leads with ≥1 visit marked Visited, how many are Won with won_at in range. */
export function visitToClose(leads: RLead[], stages: RStage[], visits: RVisit[], from: string, to: string) {
  const won = new Set(stages.filter((s) => s.kind === "won").map((s) => s.id));
  const visited = new Set(visits.filter((v) => v.status === "visited").map((v) => v.lead_id));
  const v = cohort(leads, from, to).filter((l) => visited.has(l.id));
  const w = v.filter((l) => won.has(l.stage_id) && l.won_at && dateOnly(l.won_at) >= dateOnly(from) && dateOnly(l.won_at) <= dateOnly(to));
  return { visited: v.length, won: w.length, rate: v.length ? Math.round((1000 * w.length) / v.length) / 10 : null };
}

/** Leak: leads now Lost/Dormant whose move there happened in range, by the last open stage they were in. */
export function leak(leads: RLead[], stages: RStage[], history: RHistory[], from: string, to: string) {
  const kind = new Map(stages.map((s) => [s.id, s.kind]));
  const ended = leads.filter((l) => !l.deleted_at && ["lost", "dormant"].includes(kind.get(l.stage_id) ?? "")).map((l) => {
    const hs = history.filter((h) => h.lead_id === l.id).sort((a, b) => t(a.changed_at) - t(b.changed_at) || a.id - b.id);
    const into = hs.filter((h) => h.to_stage_id === l.stage_id).at(-1);
    const lastOpen = hs.filter((h) => kind.get(h.to_stage_id) === "open").at(-1);
    return { l, endedAt: into?.changed_at ?? null, lastOpen: lastOpen?.to_stage_id ?? null, kind: kind.get(l.stage_id)! };
  }).filter((x) => x.endedAt && inRange(x.endedAt, from, to));
  const byStage = new Map<string, number>();
  const reasons = new Map<string, number>();
  for (const e of ended) {
    if (e.lastOpen) byStage.set(e.lastOpen, (byStage.get(e.lastOpen) ?? 0) + 1);
    if (e.kind === "lost" && e.l.lost_reason_id) reasons.set(e.l.lost_reason_id, (reasons.get(e.l.lost_reason_id) ?? 0) + 1);
  }
  return { total: ended.length, lost: ended.filter((e) => e.kind === "lost").length, dormant: ended.filter((e) => e.kind === "dormant").length, byStage, reasons };
}

/** Source performance over the cohort. */
export function sources(leads: RLead[], stages: RStage[], visits: RVisit[], from: string, to: string) {
  const won = new Set(stages.filter((s) => s.kind === "won").map((s) => s.id));
  const groups = new Map<string | null, RLead[]>();
  for (const l of cohort(leads, from, to)) groups.set(l.source_id, [...(groups.get(l.source_id) ?? []), l]);
  return [...groups.entries()].map(([source_id, ls]) => {
    const ids = new Set(ls.map((l) => l.id));
    const w = ls.filter((l) => won.has(l.stage_id)).length;
    const contacted = ls.filter((l) => l.first_response_at).length;
    return { source_id, leads: ls.length, contacted, contacted_pct: Math.round((1000 * contacted) / ls.length) / 10,
      visits: visits.filter((v) => v.status === "visited" && ids.has(v.lead_id)).length, won: w, win_rate: Math.round((1000 * w) / ls.length) / 10 };
  });
}

/** Response time: minutes from creation to first logged contact, over cohort leads that have one. */
export function responseTime(leads: RLead[], from: string, to: string, owner?: string) {
  const c = cohort(leads, from, to, owner);
  const mins = c.filter((l) => l.first_response_at).map((l) => (t(l.first_response_at!) - t(l.created_at)) / 60000);
  const r1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);
  return { cohort: c.length, responded: mins.length, no_response: c.length - mins.length, median_min: r1(percentile(mins, 0.5)), p90_min: r1(percentile(mins, 0.9)) };
}

/** Contact gap now: open leads past SLA with no logged contact ÷ open leads. */
export function contactGap(leads: RLead[], stages: RStage[], slaHours: number, now = new Date(), owner?: string) {
  const open = new Set(stages.filter((s) => s.kind === "open").map((s) => s.id));
  const ls = leads.filter((l) => !l.deleted_at && open.has(l.stage_id) && (!owner || l.owner_id === owner));
  const gap = ls.filter((l) => !l.last_contacted_at && !l.is_invalid && now.getTime() - t(l.created_at) > slaHours * 3600e3).length;
  return { open: ls.length, gap, pct: ls.length ? Math.round((1000 * gap) / ls.length) / 10 : null };
}

/** Leaderboard row for one member. */
export function leaderboardRow(userId: string, leads: RLead[], stages: RStage[], events: REvent[], visits: RVisit[], slaHours: number, from: string, to: string) {
  const won = new Set(stages.filter((s) => s.kind === "won").map((s) => s.id));
  const c = cohort(leads, from, to, userId);
  const within = c.filter((l) => l.first_response_at && t(l.first_response_at) - t(l.created_at) <= slaHours * 3600e3).length;
  return {
    leads: c.length,
    contacts: events.filter((e) => e.user_id === userId && e.channel !== "note" && inRange(e.occurred_at, from, to)).length,
    within_sla_pct: c.length ? Math.round((1000 * within) / c.length) / 10 : null,
    visits: visits.filter((v) => v.agent_id === userId && v.status === "visited" && inRange(v.scheduled_at, from, to)).length,
    won: leads.filter((l) => !l.deleted_at && l.owner_id === userId && won.has(l.stage_id) && l.won_at && dateOnly(l.won_at) >= dateOnly(from) && dateOnly(l.won_at) <= dateOnly(to)).length,
    median_first_response_min: responseTime(leads, from, to, userId).median_min,
  };
}
