"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/money";
import { formatCalendarDate, formatDateTime, formatDuration, todayYmd, zonedLocalToUtc } from "@/lib/time";
import { bhkLabel, propertyTypeLabel } from "@/lib/labels";
import { cn, downloadFile, errorMessage, toCsv } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Card, EmptyState, ErrorState, PageHeader, SkeletonRows, StatTile, Tabs } from "@/components/ui/misc";
import { useOrgData, useWorkspace } from "../workspace";
import { BarList, Columns, DataTable, Definition } from "./charts";

type TabKey = "overview" | "funnel" | "visits" | "leak" | "sources" | "leaderboard" | "gap" | "response";
const sb = () => supabaseBrowser();
const mins = (m: number | null | undefined) => (m === null || m === undefined ? "—" : formatDuration(m * 60_000));

export function ReportsPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { can, ws, me } = useWorkspace();
  const { activeMembers } = useOrgData();
  const team = can("reports.team");
  const tab = ((sp.get("tab") as TabKey) || (team ? "overview" : "funnel"));
  const days = sp.get("days") ?? "30";
  const [now] = React.useState(() => Date.now());
  const today = todayYmd(ws.timezone, new Date(now));
  const fromYmd = sp.get("from") ?? todayYmd(ws.timezone, new Date(now - (Number(days) - 1) * 86400e3));
  const toYmd = sp.get("to") ?? today;
  const range = {
    from: zonedLocalToUtc(`${fromYmd}T00:00`, ws.timezone).toISOString(),
    to: new Date(zonedLocalToUtc(`${toYmd}T00:00`, ws.timezone).getTime() + 86400e3).toISOString(),
  };
  const owner = team ? sp.get("agent") || null : me.user_id;
  const nav = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); if (k === "days") { n.delete("from"); n.delete("to"); } router.replace(`${pathname}?${n}`, { scroll: false }); };
  const tabs: Array<{ value: TabKey; label: string }> = [
    ...(team ? [{ value: "overview" as const, label: "Overview" }] : []),
    { value: "funnel", label: "Funnel" }, { value: "visits", label: "Visit → close" }, { value: "leak", label: "Where deals leak" },
    { value: "sources", label: "Sources" }, ...(team ? [{ value: "leaderboard" as const, label: "Leaderboard" }] : []),
    { value: "gap", label: "Contact gap" }, { value: "response", label: "Response time" },
  ];
  return (
    <div>
      <PageHeader title="Reports" sub={team ? "Whole team" : "Your leads only"} />
      <Tabs className="mb-4" value={tab} onChange={(t) => nav("tab", t)} items={tabs} />
      {tab !== "overview" && (
        <div className="mb-5 flex flex-wrap items-end gap-2">
          <Select aria-label="Date range" className="h-10 w-auto text-sm" value={sp.get("from") ? "custom" : days} onChange={(e) => e.target.value !== "custom" && nav("days", e.target.value)}>
            <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option>
            {sp.get("from") && <option value="custom">Custom</option>}
          </Select>
          <label className="text-xs font-semibold text-mute">From<Input type="date" className="mt-1 h-10 w-auto text-sm" value={fromYmd} max={toYmd} onChange={(e) => e.target.value && nav("from", e.target.value)} /></label>
          <label className="text-xs font-semibold text-mute">To<Input type="date" className="mt-1 h-10 w-auto text-sm" value={toYmd} max={today} min={fromYmd} onChange={(e) => e.target.value && nav("to", e.target.value)} /></label>
          {team && tab !== "leaderboard" && (
            <Select aria-label="Agent" className="h-10 w-auto text-sm" value={sp.get("agent") ?? ""} onChange={(e) => nav("agent", e.target.value || null)}>
              <option value="">Whole team</option>{activeMembers.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
            </Select>
          )}
          <p className="pb-2 text-xs text-mute">Leads created {formatCalendarDate(fromYmd)} – {formatCalendarDate(toYmd)} ({ws.timezone})</p>
        </div>
      )}
      {tab === "overview" && <Overview />}
      {tab === "funnel" && <FunnelReport range={range} owner={owner} />}
      {tab === "visits" && <VisitReport range={range} owner={owner} />}
      {tab === "leak" && <LeakReport range={range} owner={owner} />}
      {tab === "sources" && <SourcesReport range={range} owner={owner} />}
      {tab === "leaderboard" && team && <LeaderboardReport range={range} />}
      {tab === "gap" && <GapReport range={range} owner={owner} />}
      {tab === "response" && <ResponseReport range={range} owner={owner} />}
    </div>
  );
}

type Range = { from: string; to: string };
function useReport<T>(fn: string, range: Range, owner?: string | null, extra: Record<string, unknown> = {}) {
  const { orgId } = useWorkspace();
  return useQuery({
    queryKey: ["report", orgId, fn, range, owner, extra],
    queryFn: async () => {
      const { data, error } = await sb().rpc(fn, { p_org: orgId, p_from: range.from, p_to: range.to, ...(owner !== undefined ? { p_owner: owner } : {}), ...extra });
      if (error) throw error;
      return data as T;
    },
  });
}

function ReportCard({ title, definition, csv, children }: { title: string; definition: React.ReactNode; csv?: () => Array<Record<string, unknown>>; children: React.ReactNode }) {
  const { can, orgId } = useWorkspace();
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1 text-[17px] font-semibold">{title}<Definition>{definition}</Definition></h2>
        {csv && can("leads.export") && (
          <Button size="sm" variant="ghost" onClick={async () => {
            const rows = csv();
            downloadFile(`connex-${title.toLowerCase().replace(/\W+/g, "-")}.csv`, toCsv(rows));
            await sb().rpc("log_export", { p_org: orgId, p_kind: `report:${title}`, p_rows: rows.length });
            toast.success("CSV downloaded");
          }}><Download className="size-4" aria-hidden />CSV</Button>
        )}
      </div>
      {children}
    </Card>
  );
}

function Loading<T>({ q, empty, children }: { q: { isLoading: boolean; isError: boolean; error: unknown; data?: T; refetch: () => void }; empty?: (d: T) => boolean; children: (d: T) => React.ReactNode }) {
  if (q.isLoading) return <SkeletonRows rows={4} />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={q.refetch} />;
  if (!q.data) return null;
  if (empty?.(q.data)) return <EmptyState title="No data in this range" body="Try a longer date range." />;
  return <>{children(q.data)}</>;
}

// ---------------------------------------------------------------- Overview (owner/manager dashboard)
type Dash = {
  kpis: { total: number; active: number; hot: number; new_week: number; not_contacted: number; contacted_today: number; contacted_today_pct: number | null };
  pipeline: Array<{ stage_id: string; key: string; label: string; kind: string; count: number; budget: number }>;
  gap_by_agent: Array<{ user_id: string; name: string; open: number; gap: number }>;
  recent_rivals: Array<{ id: string; agency: string; property_type: string; bhk: string | null; location: string; price: number; currency: string; observed_at: string }>;
  upcoming_visits: Array<{ id: string; lead_id: string; lead_name: string; scheduled_at: string; property_text: string; status: string; agent_name: string | null }>;
  digest: { for_date: string; payload: Record<string, unknown>; created_at: string } | null;
};

function Overview() {
  const { orgId, ws } = useWorkspace();
  const q = useQuery({
    queryKey: ["dashboard", orgId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await sb().rpc("dashboard", { p_org: orgId });
      if (error) throw error;
      return data as Dash;
    },
  });
  const preview = useQuery({
    queryKey: ["digest-preview", orgId],
    enabled: !!q.data && !q.data.digest,
    queryFn: async () => (await sb().rpc("digest_preview", { p_org: orgId })).data as Record<string, unknown>,
  });
  return (
    <Loading q={q}>
      {(d) => {
        const kpis: Array<{ label: string; value: React.ReactNode; href: string; tone?: "red"; sub?: string }> = [
          { label: "Total leads", value: d.kpis.total, href: "/app/leads" },
          { label: "Active", value: d.kpis.active, href: "/app/leads?view=active" },
          { label: "Hot", value: d.kpis.hot, href: "/app/leads?view=hot" },
          { label: "New this week", value: d.kpis.new_week, href: "/app/leads?view=created_week" },
          { label: "Contacted today", value: d.kpis.contacted_today_pct === null ? "—" : `${d.kpis.contacted_today_pct}%`, href: "/app/leads?view=active", sub: `${d.kpis.contacted_today} of ${d.kpis.active} active` },
          { label: "Not contacted now", value: d.kpis.not_contacted, href: "/app/leads?view=not_contacted", tone: d.kpis.not_contacted ? "red" : undefined },
        ];
        const maxStage = Math.max(1, ...d.pipeline.map((p) => p.count));
        const dg = d.digest?.payload ?? preview.data;
        return (
          <div className="space-y-5">
            <div className="grid grid-cols-2 divide-paper/10 overflow-hidden rounded-[6px] bg-ink sm:grid-cols-3 lg:grid-cols-6 lg:divide-x" data-testid="kpis">
              {kpis.map((k) => (
                <Link key={k.label} href={k.href} className="hover:bg-paper/5" data-testid={`kpi-${k.label.toLowerCase().replace(/\W+/g, "-")}`}>
                  <StatTile label={k.label} value={k.value} tone={k.tone} sub={k.sub} />
                </Link>
              ))}
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <ReportCard title="Pipeline by stage" definition="Current number of leads in each stage. Click a bar to open those leads.">
                <BarList max={maxStage} highlight={(k) => k === "negotiation"} items={d.pipeline.map((p) => ({ key: p.key, label: p.label, value: p.count, href: `/app/leads?stage=${p.stage_id}`, sub: p.budget ? `· ${formatMoney(p.budget, ws.currency)}` : undefined }))} />
              </ReportCard>
              <ReportCard title="Contact gap by agent" definition={`Open leads that are past the ${ws.settings.sla_hours} h first-contact SLA or have had no contact for ${ws.settings.no_contact_days}+ days, per agent.`}>
                {d.gap_by_agent.length === 0 ? <p className="text-sm text-mute">No agents yet.</p> : (
                  <BarList highlight={() => true} items={d.gap_by_agent.map((g) => ({ key: g.user_id, label: g.name, value: g.gap, sub: `of ${g.open} open`, href: `/app/leads?view=not_contacted&owner=${g.user_id}` }))} />
                )}
              </ReportCard>
              <ReportCard title="Upcoming site visits" definition="Scheduled, confirmed or rescheduled visits from today.">
                {d.upcoming_visits.length === 0 ? <p className="text-sm text-mute">No visits scheduled.</p> : (
                  <ul className="divide-y divide-line-soft text-sm">{d.upcoming_visits.map((v) => (
                    <li key={v.id} className="flex flex-wrap justify-between gap-2 py-2"><Link className="font-semibold hover:underline" href={`/app/leads/${v.lead_id}`}>{v.lead_name}</Link><span className="text-mute">{formatDateTime(v.scheduled_at, ws.timezone)} · {v.property_text}{v.agent_name ? ` · ${v.agent_name}` : ""}</span></li>
                  ))}</ul>
                )}
              </ReportCard>
              <ReportCard title="Latest rival entries" definition="The five most recently added rival listings.">
                {d.recent_rivals.length === 0 ? <p className="text-sm text-mute">No rival entries yet.</p> : (
                  <ul className="divide-y divide-line-soft text-sm">{d.recent_rivals.map((r) => (
                    <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2"><span><strong>{r.agency}</strong> · {[bhkLabel(r.bhk), propertyTypeLabel(r.property_type)].filter(Boolean).join(" ")} · {r.location}</span><span className="tabular font-semibold">{formatMoney(r.price, r.currency)} <span className="font-normal text-mute">· {formatCalendarDate(r.observed_at)}</span></span></li>
                  ))}</ul>
                )}
              </ReportCard>
            </div>
            {dg && (
              <Card className="p-5" data-testid="digest-card">
                <p className="eyebrow">{d.digest ? `Daily digest · ${formatCalendarDate(d.digest.for_date)}` : "Today so far"}</p>
                <div className="mt-3 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                  {([["New leads", dg.new_leads_today], ["Contacts logged", dg.contacts_today], ["Not contacted now", dg.not_contacted_now], ["Overdue follow-ups", dg.overdue_followups], ["Hot leads", dg.hot_leads], ["Visits tomorrow", dg.visits_tomorrow], ["Won today", dg.won_today], ["Rival entries today", dg.rival_entries_today]] as const).map(([k, v]) => (
                    <div key={k}><p className="text-xs text-mute">{k}</p><p className="tabular text-xl font-semibold">{String(v ?? 0)}</p></div>
                  ))}
                </div>
                <p className="mt-3 text-xs text-mute">{d.digest ? `Built at ${formatDateTime(d.digest.created_at, ws.timezone)}.` : `The digest is built daily at ${ws.settings.digest_hour ?? 20}:00.`} {process.env.NEXT_PUBLIC_DIGEST_EMAIL === "1" ? "Owners also get it by email." : ""}</p>
              </Card>
            )}
          </div>
        );
      }}
    </Loading>
  );
}

// ---------------------------------------------------------------- individual reports
function FunnelReport({ range, owner }: { range: Range; owner: string | null }) {
  const q = useReport<{ cohort: number; stages: Array<{ stage_id: string; key: string; label: string; reached: number; pct: number | null }> }>("report_funnel", range, owner);
  return (
    <ReportCard title="Conversion by stage" definition="Of the leads created in the date range, the share that ever reached each stage (from stage history). A lead counts for every stage it passed through."
      csv={() => (q.data?.stages ?? []).map((s) => ({ stage: s.label, reached: s.reached, percent_of_cohort: s.pct }))}>
      <Loading q={q} empty={(d) => d.cohort === 0}>
        {(d) => (<>
          <p className="mb-4 text-sm text-mute">{d.cohort} leads created in range</p>
          <BarList max={d.cohort} highlight={(k) => k === "won"} format={(n) => `${n}`} items={d.stages.map((s) => ({ key: s.key, label: s.label, value: s.reached, sub: s.pct === null ? "" : `${s.pct}%` }))} />
        </>)}
      </Loading>
    </ReportCard>
  );
}

function VisitReport({ range, owner }: { range: Range; owner: string | null }) {
  const q = useReport<{ visited: number; won: number; rate: number | null }>("report_visit_to_close", range, owner);
  return (
    <ReportCard title="Site visit to close" definition="Leads created in range with at least one visit marked Visited (denominator), and how many of those are Won with a close date in range (numerator)."
      csv={() => (q.data ? [q.data] : [])}>
      <Loading q={q} empty={(d) => d.visited === 0}>
        {(d) => (
          <div className="grid grid-cols-3 gap-4">
            <div><p className="text-xs text-mute">Leads with a visit</p><p className="tabular text-3xl font-semibold">{d.visited}</p></div>
            <div><p className="text-xs text-mute">Won</p><p className="tabular text-3xl font-semibold">{d.won}</p></div>
            <div><p className="text-xs text-mute">Visit-to-close</p><p className="tabular text-3xl font-semibold text-red">{d.rate === null ? "—" : `${d.rate}%`}</p></div>
          </div>
        )}
      </Loading>
    </ReportCard>
  );
}

function LeakReport({ range, owner }: { range: Range; owner: string | null }) {
  const q = useReport<{ total: number; lost: number; dormant: number; by_stage: Array<{ stage_id: string; label: string; key: string; count: number }>; reasons: Array<{ label: string; count: number }> }>("report_leak", range, owner);
  return (
    <ReportCard title="Where deals leak" definition="Leads that moved to Lost or Dormant during the range, grouped by the last open stage they were in before leaving, plus the most common lost reasons."
      csv={() => [...(q.data?.by_stage ?? []).map((s) => ({ group: "last open stage", label: s.label, count: s.count })), ...(q.data?.reasons ?? []).map((r) => ({ group: "lost reason", label: r.label, count: r.count }))]}>
      <Loading q={q} empty={(d) => d.total === 0}>
        {(d) => (
          <div className="grid gap-6 md:grid-cols-2">
            <div><p className="mb-3 text-sm text-mute">{d.total} leads left the pipeline ({d.lost} lost, {d.dormant} dormant). They were last in:</p>
              <BarList highlight={(k) => k === "negotiation"} items={d.by_stage.map((s) => ({ key: s.key, label: s.label, value: s.count }))} /></div>
            <div><p className="mb-3 text-sm text-mute">Top lost reasons</p>
              {d.reasons.length === 0 ? <p className="text-sm text-mute">No lost reasons recorded.</p> : <BarList items={d.reasons.map((r) => ({ key: r.label, label: r.label, value: r.count }))} />}</div>
          </div>
        )}
      </Loading>
    </ReportCard>
  );
}

function SourcesReport({ range, owner }: { range: Range; owner: string | null }) {
  const q = useReport<Array<{ source: string; leads: number; contacted: number; contacted_pct: number; visits: number; won: number; win_rate: number }>>("report_sources", range, owner);
  return (
    <ReportCard title="Source performance" definition="For leads created in range, grouped by source: how many came in, % contacted at least once, visits marked Visited, Won, and win rate (Won ÷ leads)."
      csv={() => q.data ?? []}>
      <Loading q={q} empty={(d) => d.length === 0}>
        {(d) => (<div className="space-y-5">
          <BarList items={d.map((s) => ({ key: s.source, label: s.source, value: s.leads, sub: `· ${s.win_rate}% won` }))} />
          <DataTable caption="Source performance" columns={[{ key: "source", label: "Source" }, { key: "leads", label: "Leads", align: "right" }, { key: "contacted", label: "Contacted %", align: "right" }, { key: "visits", label: "Visits", align: "right" }, { key: "won", label: "Won", align: "right" }, { key: "win", label: "Win rate", align: "right" }]}
            rows={d.map((s) => ({ source: s.source, leads: s.leads, contacted: `${s.contacted_pct}%`, visits: s.visits, won: s.won, win: `${s.win_rate}%` }))} />
        </div>)}
      </Loading>
    </ReportCard>
  );
}

function LeaderboardReport({ range }: { range: Range }) {
  const q = useReport<Array<{ user_id: string; name: string; role: string; leads: number; contacts: number; within_sla_pct: number | null; visits: number; won: number; median_first_response_min: number | null }>>("report_leaderboard", range);
  const { ws } = useWorkspace();
  return (
    <ReportCard title="Agent leaderboard" definition={`Per member: leads they own that were created in range; contacts they logged in range (notes excluded); % of their new leads first contacted within ${ws.settings.sla_hours} h; visits marked Visited in range; Won with a close date in range; median time to first contact.`}
      csv={() => q.data ?? []}>
      <Loading q={q} empty={(d) => d.length === 0}>
        {(d) => (
          <DataTable caption="Agent leaderboard" columns={[{ key: "name", label: "Member" }, { key: "leads", label: "Leads", align: "right" }, { key: "contacts", label: "Contacts", align: "right" }, { key: "sla", label: "Within SLA", align: "right" }, { key: "visits", label: "Visits", align: "right" }, { key: "won", label: "Won", align: "right" }, { key: "median", label: "Median 1st response", align: "right" }]}
            rows={d.map((r) => ({ name: <span><strong>{r.name}</strong> <span className="text-xs capitalize text-mute">{r.role}</span></span>, leads: r.leads, contacts: r.contacts, sla: r.within_sla_pct === null ? "—" : `${r.within_sla_pct}%`, visits: r.visits, won: r.won, median: mins(r.median_first_response_min) }))} />
        )}
      </Loading>
    </ReportCard>
  );
}

function GapReport({ range, owner }: { range: Range; owner: string | null }) {
  const { ws } = useWorkspace();
  const q = useReport<{ overall: { open: number; gap: number }; by_agent: Array<{ name: string; open: number; gap: number }>; trend: Array<{ day: string; eligible: number; gap: number; pct: number | null }> }>("report_contact_gap", range, owner);
  return (
    <ReportCard title="Contact gap" definition={`Now: open leads past the ${ws.settings.sla_hours} h SLA with no logged contact ÷ open leads. Daily trend: of leads created in the range that were at least ${ws.settings.sla_hours} h old at the end of each day, the share still without a first contact by then.`}
      csv={() => (q.data?.trend ?? []).map((t) => ({ day: t.day, eligible: t.eligible, without_contact: t.gap, percent: t.pct }))}>
      <Loading q={q}>
        {(d) => (
          <div className="space-y-6">
            <p className="text-sm"><span className={cn("tabular text-3xl font-semibold", d.overall.gap && "text-red")}>{d.overall.open ? Math.round((1000 * d.overall.gap) / d.overall.open) / 10 : 0}%</span> <span className="text-mute">· {d.overall.gap} of {d.overall.open} open leads not contacted within SLA</span></p>
            {d.trend.length > 1 && <Columns label="Daily contact gap %" points={d.trend.map((t) => ({ x: formatCalendarDate(t.day), y: t.pct }))} format={(n) => `${n}%`} />}
            <BarList highlight={() => true} items={d.by_agent.map((a) => ({ key: a.name, label: a.name, value: a.gap, sub: `of ${a.open}` }))} />
          </div>
        )}
      </Loading>
    </ReportCard>
  );
}

function ResponseReport({ range, owner }: { range: Range; owner: string | null }) {
  const q = useReport<{ cohort: number; responded: number; no_response: number; median_min: number | null; p90_min: number | null; buckets: Array<{ label: string; count: number }> }>("report_response_time", range, owner);
  return (
    <ReportCard title="Response time" definition="Time from a lead arriving (created) to its first logged contact (call, WhatsApp, visit… — notes don't count). Median and 90th percentile over leads created in range that have been contacted."
      csv={() => (q.data ? [{ cohort: q.data.cohort, responded: q.data.responded, no_response: q.data.no_response, median_minutes: q.data.median_min, p90_minutes: q.data.p90_min }] : [])}>
      <Loading q={q} empty={(d) => d.cohort === 0}>
        {(d) => (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-4">
              <div><p className="text-xs text-mute">Median</p><p className="tabular text-3xl font-semibold">{mins(d.median_min)}</p></div>
              <div><p className="text-xs text-mute">90th percentile</p><p className="tabular text-3xl font-semibold">{mins(d.p90_min)}</p></div>
              <div><p className="text-xs text-mute">Never contacted</p><p className={cn("tabular text-3xl font-semibold", d.no_response && "text-red")}>{d.no_response}</p></div>
            </div>
            <BarList items={d.buckets.map((b) => ({ key: b.label, label: b.label, value: b.count }))} />
          </div>
        )}
      </Loading>
    </ReportCard>
  );
}
