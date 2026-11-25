"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BarChart3, Check, ChevronDown, Clock, Copy, Flame, RefreshCw } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cacheGet, cacheSet, isNetworkError } from "@/lib/offline-queue";
import { formatPhone } from "@/lib/phone";
import { formatMoney } from "@/lib/money";
import { formatCalendarDate, formatRelative, formatTime, formatDateTime, freshness, slaChip, ageInDays } from "@/lib/time";
import { bhkLabel, propertyTypeLabel, sourceTypeLabel } from "@/lib/labels";
import { cn, copyText, errorMessage } from "@/lib/utils";
import { Badge, EmptyState, ErrorState, OfflineNote, PageHeader, SkeletonRows, StageChip } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { ContactButtons } from "./contact-buttons";
import { useOrgData, useWorkspace } from "./workspace";

export type LeadCard = {
  id: string; name: string; phone_e164: string; stage_id: string; stage_key: string; stage_label: string; stage_kind: string;
  owner_id: string | null; owner_name: string | null; is_hot: boolean; consent_status: string; is_invalid: boolean;
  last_contacted_at: string | null; last_contacted_by_name: string | null; created_at: string; next_followup_at: string | null;
  budget_min: number | null; budget_max: number | null; currency: string; property_type: string | null; bhk: string | null;
  preferred_location_ids: string[]; source_name: string | null; updated_at: string;
};
type FollowUp = LeadCard & { task_id: string; due_at: string; task_type: string; task_title: string | null; overdue: boolean };
type Visit = LeadCard & { visit_id: string; scheduled_at: string; property_text: string; visit_status: string; visit_location: string | null };
type Rival = { id: string; agency: string; property_type: string; bhk: string | null; location: string; price: number; currency: string; observed_at: string; source_type: string; matching_leads: number; created_at: string; updated_at: string };
type Feed = {
  generated_at: string; sla_hours: number; not_contacted: LeadCard[]; not_contacted_count: number; awaiting_contact: LeadCard[];
  followups: FollowUp[]; visits: Visit[]; dormant: LeadCard[]; dormant_count: number; rivals: Rival[];
};

export function TodayScreen() {
  const { orgId, ws, me, can } = useWorkspace();
  const { activeMembers } = useOrgData();
  const team = can("leads.assign");
  const [scope, setScope] = React.useState<string>("me");
  const key = ["today", orgId, scope];
  const [offlineAt, setOfflineAt] = React.useState<string | null>(null);
  const q = useQuery({
    queryKey: key,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const cacheKey = `today:${orgId}:${scope}`;
      try {
        const [s, agent] = scope.startsWith("agent:") ? ["agent", scope.slice(6)] : [scope, null];
        const { data, error } = await supabaseBrowser().rpc("today_feed", { p_org: orgId, p_scope: s, p_agent: agent });
        if (error) throw error;
        void cacheSet(cacheKey, data);
        setOfflineAt(null);
        return data as Feed;
      } catch (e) {
        if (isNetworkError(e)) {
          const cached = await cacheGet<Feed>(cacheKey);
          if (cached) { setOfflineAt(cached.at); return cached.value; }
        }
        throw e;
      }
    },
  });
  usePullToRefresh(() => q.refetch());

  const f = q.data;
  const s = { sla_hours: ws.settings.sla_hours ?? 2, no_contact_days: ws.settings.no_contact_days ?? 7, dormant_days: ws.settings.dormant_days ?? 30 };
  const greeting = (() => { const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: ws.timezone }).format(new Date())); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; })();

  return (
    <div>
      <PageHeader
        eyebrow={new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: ws.timezone }).format(new Date())}
        title={`${greeting}${me.profile.name ? `, ${me.profile.name.split(" ")[0]}` : ""}`}
        sub="Who to call today — red means it needs you now."
        actions={
          <>
            {team && (
              <Select aria-label="Whose leads" className="h-10 w-auto min-w-[140px]" value={scope} onChange={(e) => setScope(e.target.value)} data-testid="today-scope">
                <option value="me">My leads</option>
                <option value="team">Whole team</option>
                {activeMembers.filter((m) => m.user_id !== me.user_id).map((m) => <option key={m.user_id} value={`agent:${m.user_id}`}>{m.name}</option>)}
              </Select>
            )}
            {can("reports.team") && <Button asChild variant="outline" size="sm"><Link href="/app/reports"><BarChart3 className="size-4" aria-hidden />Overview</Link></Button>}
            <Button variant="ghost" size="icon-sm" aria-label="Refresh" onClick={() => q.refetch()} disabled={q.isFetching}><RefreshCw className={cn("size-4", q.isFetching && "animate-spin")} aria-hidden /></Button>
          </>
        }
      />
      {offlineAt && <div className="mb-4"><OfflineNote /><p className="text-xs text-mute">Saved {formatRelative(offlineAt)}</p></div>}
      {q.isLoading && <SkeletonRows rows={6} />}
      {q.isError && !f && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />}
      {f && (
        <div className="space-y-4">
          <Section id="not-contacted" title="Not contacted" count={f.not_contacted_count} tone={f.not_contacted_count ? "red" : undefined}
            hint={`No contact within ${s.sla_hours} h of arriving, or nothing logged for ${s.no_contact_days}+ days`}>
            {f.not_contacted.length === 0 && f.awaiting_contact.length === 0 ? (
              <AllClear text="Every lead has been contacted on time." />
            ) : (
              <ul className="divide-y divide-line-soft">
                {f.not_contacted.map((l) => <LeadRow key={l.id} lead={l} chip={slaChip(l, s)} showOwner={scope !== "me"} />)}
                {f.awaiting_contact.length > 0 && (
                  <li className="bg-wash px-4 py-2 text-xs font-semibold uppercase tracking-wide text-mute">Awaiting first contact ({f.awaiting_contact.length})</li>
                )}
                {f.awaiting_contact.map((l) => <LeadRow key={l.id} lead={l} chip={slaChip(l, s)} showOwner={scope !== "me"} />)}
              </ul>
            )}
          </Section>

          <Section id="followups" title="Follow-ups due" count={f.followups.length} tone={f.followups.some((x) => x.overdue) ? "red" : undefined} hint="Overdue and due today">
            {f.followups.length === 0 ? <AllClear text="No follow-ups due today." /> : (
              <ul className="divide-y divide-line-soft">{f.followups.map((t) => <FollowUpRow key={t.task_id} t={t} showOwner={scope !== "me"} />)}</ul>
            )}
          </Section>

          <Section id="visits" title="Site visits today & tomorrow" count={f.visits.length}>
            {f.visits.length === 0 ? <AllClear text="No site visits scheduled for today or tomorrow." /> : (
              <ul className="divide-y divide-line-soft">{f.visits.map((v) => <VisitRow key={v.visit_id} v={v} />)}</ul>
            )}
          </Section>

          <Section id="dormant" title="Dormant to revive" count={f.dormant_count} hint={`No contact for ${s.dormant_days}+ days, or marked Dormant`}
            action={f.dormant_count > 0 ? <Link className="text-sm font-semibold underline underline-offset-4" href="/app/leads?view=dormant">View all</Link> : undefined}>
            {f.dormant.length === 0 ? <AllClear text="Nothing has gone quiet." /> : (
              <ul className="divide-y divide-line-soft">{f.dormant.map((l) => <LeadRow key={l.id} lead={l} chip={{ text: `Quiet ${l.last_contacted_at ? formatRelative(l.last_contacted_at).replace(" ago", "") : "since " + formatRelative(l.created_at).replace(" ago", "")}`, tone: "neutral" }} showOwner={scope !== "me"} />)}</ul>
            )}
          </Section>

          <Section id="rivals" title="Rival changes in my pockets" count={f.rivals.length} hint="Added or updated in the last 7 days where your active leads want to buy"
            action={<Link className="text-sm font-semibold underline underline-offset-4" href="/app/competitors">Board</Link>}>
            {f.rivals.length === 0 ? <AllClear text="No rival changes in your leads' preferred pockets this week." /> : (
              <ul className="divide-y divide-line-soft">{f.rivals.map((r) => <RivalRow key={r.id} r={r} tz={ws.timezone} />)}</ul>
            )}
          </Section>
          <p className="text-center text-xs text-mute">Updated {formatTime(f.generated_at, ws.timezone)} · refreshes every minute</p>
        </div>
      )}
    </div>
  );
}

function Section({ id, title, count, tone, hint, action, children }: { id: string; title: string; count: number; tone?: "red"; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(true);
  return (
    <section aria-labelledby={`${id}-h`} className="overflow-hidden rounded-[6px] border border-line" data-testid={`section-${id}`}>
      <div className="flex items-center gap-3 px-4 py-3">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={`${id}-body`} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left">
          <span className={cn("tabular flex h-7 min-w-7 items-center justify-center rounded-[4px] px-1.5 text-[13px] font-bold", tone === "red" ? "bg-red text-paper" : "bg-ink text-paper")} data-testid={`count-${id}`}>{count}</span>
          <span className="min-w-0">
            <span id={`${id}-h`} className="block text-[15px] font-semibold">{title}</span>
            {hint && <span className="block truncate text-xs text-mute">{hint}</span>}
          </span>
          <ChevronDown className={cn("ml-auto size-5 shrink-0 text-mute transition-transform", !open && "-rotate-90")} aria-hidden />
        </button>
        {action}
      </div>
      {open && <div id={`${id}-body`} className="border-t border-line-soft">{children}</div>}
    </section>
  );
}

function AllClear({ text }: { text: string }) {
  return <p className="flex items-center gap-2 px-4 py-5 text-sm text-mute"><Check className="size-4 text-green" aria-hidden />{text}</p>;
}

export function LastContact({ lead }: { lead: Pick<LeadCard, "last_contacted_at" | "last_contacted_by_name"> }) {
  return <span>{lead.last_contacted_at ? <>last contact: {formatRelative(lead.last_contacted_at)}{lead.last_contacted_by_name ? ` by ${lead.last_contacted_by_name.split(" ")[0]}` : ""}</> : "never contacted"}</span>;
}

function LeadRow({ lead, chip, showOwner }: { lead: LeadCard; chip?: { text: string; tone: "red" | "neutral" }; showOwner?: boolean }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center" data-testid="today-lead-row">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/app/leads/${lead.id}`} className="font-semibold hover:underline">{lead.name}</Link>
          {lead.is_hot && <Flame className="size-4 text-red" aria-label="Hot lead" />}
          <StageChip label={lead.stage_label} kind={lead.stage_kind} stageKey={lead.stage_key} />
          {chip && <Badge tone={chip.tone === "red" ? "red" : "outline"}>{chip.text}</Badge>}
        </div>
        <p className="mt-0.5 text-sm text-mute">
          <span className="tabular text-ink">{formatPhone(lead.phone_e164)}</span> · <LastContact lead={lead} />
          {showOwner && <> · {lead.owner_name ?? "Unassigned"}</>}
        </p>
      </div>
      <ContactButtons lead={lead} compact />
    </li>
  );
}

function FollowUpRow({ t, showOwner }: { t: FollowUp; showOwner?: boolean }) {
  const { orgId, ws, readOnly } = useWorkspace();
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState<string | null>(null);
  async function update(kind: "done" | "1h" | "tomorrow") {
    setBusy(kind);
    const patch = kind === "done" ? { status: "done" } : { due_at: kind === "1h" ? new Date(Date.now() + 3_600_000).toISOString() : tomorrow10(ws.timezone) };
    const { error } = await supabaseBrowser().from("tasks").update(patch).eq("id", t.task_id);
    setBusy(null);
    if (error) return toast.error(errorMessage(error));
    toast.success(kind === "done" ? "Follow-up completed" : "Snoozed");
    void qc.invalidateQueries({ queryKey: ["today", orgId] });
  }
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center" data-testid="followup-row">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/app/leads/${t.id}`} className="font-semibold hover:underline">{t.name}</Link>
          <Badge tone={t.overdue ? "red" : "outline"}><Clock className="size-3" aria-hidden />{t.overdue ? `Overdue · ${formatRelative(t.due_at).replace(" ago", "")}` : `Due ${formatTime(t.due_at, ws.timezone)}`}</Badge>
          <StageChip label={t.stage_label} kind={t.stage_kind} stageKey={t.stage_key} />
        </div>
        <p className="mt-0.5 text-sm text-mute">{t.task_title ?? "Follow up"} · <LastContact lead={t} />{showOwner && <> · {t.owner_name ?? "Unassigned"}</>}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ContactButtons lead={t} compact />
        {!readOnly && (
          <>
            <Button size="sm" variant="ghost" loading={busy === "1h"} onClick={() => update("1h")}>+1 h</Button>
            <Button size="sm" variant="ghost" loading={busy === "tomorrow"} onClick={() => update("tomorrow")}>Tomorrow</Button>
            <Button size="sm" variant="outline" loading={busy === "done"} onClick={() => update("done")} aria-label={`Mark follow-up with ${t.name} done`}><Check className="size-4" aria-hidden />Done</Button>
          </>
        )}
      </div>
    </li>
  );
}

export function tomorrow10(tz: string) {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + 86_400_000));
  // 10:00 local -> UTC via offset of that zone
  const probe = new Date(`${ymd}T10:00:00Z`);
  const offsetMin = (new Date(probe.toLocaleString("en-US", { timeZone: tz })).getTime() - new Date(probe.toLocaleString("en-US", { timeZone: "UTC" })).getTime()) / 60000;
  return new Date(probe.getTime() - offsetMin * 60000).toISOString();
}

export function visitConfirmationText(v: { name: string; scheduled_at: string; property_text: string; visit_location?: string | null }, tz: string, agent: string, brokerage: string) {
  return `Hi ${v.name.split(" ")[0]}, confirming your site visit for ${v.property_text}${v.visit_location ? ` at ${v.visit_location}` : ""} on ${formatDateTime(v.scheduled_at, tz)}. Location: [map link]. — ${agent}, ${brokerage}`;
}

function VisitRow({ v }: { v: Visit }) {
  const { ws, me } = useWorkspace();
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="ink">{formatDateTime(v.scheduled_at, ws.timezone)}</Badge>
          <Link href={`/app/leads/${v.id}`} className="font-semibold hover:underline">{v.name}</Link>
          <Badge tone="outline" className="capitalize">{v.visit_status.replace("_", " ")}</Badge>
        </div>
        <p className="mt-0.5 text-sm text-mute">{v.property_text}{v.visit_location ? ` · ${v.visit_location}` : ""}</p>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={v.consent_status === "withdrawn"} title={v.consent_status === "withdrawn" ? "Consent withdrawn — messaging is blocked" : undefined}
          onClick={async () => { if (await copyText(visitConfirmationText(v, ws.timezone, me.profile.name, ws.name))) toast.success("Confirmation message copied"); }}>
          <Copy className="size-4" aria-hidden />Copy confirmation
        </Button>
        <ContactButtons lead={v} compact />
      </div>
    </li>
  );
}

function RivalRow({ r, tz }: { r: Rival; tz: string }) {
  const fr = freshness(r.observed_at, new Date(), tz);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
      <span className="font-semibold">{r.agency}</span>
      <span>{[bhkLabel(r.bhk), propertyTypeLabel(r.property_type)].filter(Boolean).join(" ")} · {r.location}</span>
      <span className="tabular font-semibold">{formatMoney(r.price, r.currency)}</span>
      <span className={cn("text-xs", fr === "aging" ? "text-amber" : fr === "stale" ? "text-mute-2" : "text-mute")}>
        seen {formatCalendarDate(r.observed_at)} ({ageInDays(r.observed_at, new Date(), tz)} d) · {sourceTypeLabel(r.source_type)}
      </span>
      <span className="ml-auto text-xs text-mute">{r.matching_leads} of your active lead{r.matching_leads === 1 ? "" : "s"} want this pocket</span>
    </li>
  );
}

/** Pull down at the top of the page to refresh (touch devices). */
function usePullToRefresh(onRefresh: () => void) {
  React.useEffect(() => {
    let startY: number | null = null;
    const start = (e: TouchEvent) => { startY = window.scrollY === 0 ? e.touches[0].clientY : null; };
    const end = (e: TouchEvent) => {
      if (startY !== null && e.changedTouches[0].clientY - startY > 90) onRefresh();
      startY = null;
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchend", end, { passive: true });
    return () => { window.removeEventListener("touchstart", start); window.removeEventListener("touchend", end); };
  }, [onRefresh]);
}
