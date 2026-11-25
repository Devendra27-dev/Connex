"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRightLeft, CalendarPlus, Check, Copy, CornerDownRight, FileText, Plus, ShieldCheck, ShieldOff } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/money";
import { formatCalendarDate, formatDateTime, formatRelative, freshness, utcToZonedLocalInput, zonedLocalToUtc, ageInDays } from "@/lib/time";
import { channelLabel, outcomeLabel, propertyTypeLabel, sourceTypeLabel, TASK_TYPES, VISIT_STATUSES, bhkLabel } from "@/lib/labels";
import { cn, copyText, errorMessage } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea, Toggle } from "@/components/ui/form";
import { Badge, EmptyState, ErrorState, Skeleton } from "@/components/ui/misc";
import { Confirm, Modal } from "@/components/ui/dialog";
import { useOrgData, useWorkspace } from "../workspace";
import { useOutcome } from "../outcome-sheet";
import { visitConfirmationText, tomorrow10, type LeadCard } from "../today";

const sb = () => supabaseBrowser();

export function Panel({ title, action, children, id }: { title: string; action?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section className="rounded-[6px] border border-line" aria-labelledby={id ? `${id}-title` : undefined} data-testid={id ? `panel-${id}` : undefined}>
      <header className="flex min-h-12 items-center justify-between gap-2 border-b border-line-soft px-4 py-2">
        <h2 id={id ? `${id}-title` : undefined} className="text-[15px] font-semibold">{title}</h2>
        {action}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

// ---------------------------------------------------------------- Contact Ledger
type Ev = { id: string; channel: string; direction: string; outcome: string | null; note: string | null; occurred_at: string; user_id: string | null; source: string; corrects_event_id: string | null };
type Hist = { id: number; from_stage_id: string | null; to_stage_id: string; changed_by: string | null; changed_at: string; reason: string | null };

export function LedgerPanel({ lead }: { lead: LeadCard }) {
  const { ws, readOnly } = useWorkspace();
  const { memberName, stageById } = useOrgData();
  const { open } = useOutcome();
  const [channel, setChannel] = React.useState("");
  const q = useQuery({
    queryKey: ["lead", lead.id, "ledger"],
    queryFn: async () => {
      const [ev, hist] = await Promise.all([
        sb().from("contact_events").select("id,channel,direction,outcome,note,occurred_at,user_id,source,corrects_event_id").eq("lead_id", lead.id).order("occurred_at", { ascending: false }).limit(500),
        sb().from("stage_history").select("id,from_stage_id,to_stage_id,changed_by,changed_at,reason").eq("lead_id", lead.id).order("changed_at", { ascending: false }),
      ]);
      if (ev.error) throw ev.error;
      if (hist.error) throw hist.error;
      return { events: ev.data as Ev[], history: hist.data as Hist[] };
    },
  });
  const items = React.useMemo(() => {
    if (!q.data) return [];
    const evs = q.data.events.filter((e) => !channel || e.channel === channel).map((e) => ({ kind: "event" as const, at: e.occurred_at, e }));
    const hs = channel ? [] : q.data.history.map((h) => ({ kind: "stage" as const, at: h.changed_at, h }));
    return [...evs, ...hs].sort((a, b) => b.at.localeCompare(a.at));
  }, [q.data, channel]);
  const byId = new Map((q.data?.events ?? []).map((e) => [e.id, e]));
  const correctedIds = new Set((q.data?.events ?? []).map((e) => e.corrects_event_id).filter(Boolean));

  return (
    <Panel id="ledger" title="Contact Ledger" action={
      <Select aria-label="Filter by channel" className="h-9 w-auto text-sm" value={channel} onChange={(e) => setChannel(e.target.value)}>
        <option value="">All activity</option>
        {["call", "whatsapp", "sms", "email", "visit", "walkin", "note"].map((c) => <option key={c} value={c}>{channelLabel(c)}</option>)}
      </Select>
    }>
      {q.isLoading && <div className="space-y-3"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>}
      {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />}
      {q.data && items.length === 0 && <EmptyState title="Nothing logged yet" body="Call or WhatsApp this lead, then log what happened." action={readOnly ? undefined : { label: "Log contact", onClick: () => open(lead) }} />}
      <ol className="relative space-y-4 border-l border-line pl-5" aria-label="Timeline, newest first">
        {items.map((it) => it.kind === "stage" ? (
          <li key={`h${it.h.id}`} className="relative">
            <span className="absolute -left-[25px] top-1.5 size-2.5 rounded-full border-2 border-paper bg-mute-2" aria-hidden />
            <p className="flex flex-wrap items-center gap-1.5 text-sm"><ArrowRightLeft className="size-3.5 text-mute" aria-hidden />
              {it.h.from_stage_id ? <>Stage <strong>{stageById(it.h.from_stage_id)?.label}</strong> → <strong>{stageById(it.h.to_stage_id)?.label}</strong></> : <>Created in <strong>{stageById(it.h.to_stage_id)?.label}</strong></>}
            </p>
            <p className="text-xs text-mute">{formatDateTime(it.h.changed_at, ws.timezone)} · {it.h.changed_by ? memberName(it.h.changed_by) : "system"}{it.h.reason ? ` · “${it.h.reason}”` : ""}</p>
          </li>
        ) : (
          <li key={it.e.id} className="relative" data-testid="ledger-entry">
            <span className={cn("absolute -left-[26px] top-1 size-3 rounded-full border-2 border-paper", it.e.channel === "note" ? "bg-mute" : "bg-ink")} aria-hidden />
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="ink">{channelLabel(it.e.channel)}</Badge>
              {it.e.outcome && <Badge tone={["not_interested", "wrong_number"].includes(it.e.outcome) ? "muted" : "outline"}>{it.e.outcome === "form_submitted" ? "Form submitted" : outcomeLabel(it.e.outcome)}</Badge>}
              {it.e.direction === "inbound" && <Badge tone="neutral">Inbound</Badge>}
              {correctedIds.has(it.e.id) && <Badge tone="amber">Corrected below</Badge>}
            </div>
            {it.e.corrects_event_id && (
              <p className="mt-1 flex items-center gap-1 text-xs text-amber"><CornerDownRight className="size-3" aria-hidden />Correction of the {channelLabel(byId.get(it.e.corrects_event_id)?.channel)} entry from {formatDateTime(byId.get(it.e.corrects_event_id)?.occurred_at, ws.timezone)}</p>
            )}
            {it.e.note && <p className="mt-1 whitespace-pre-wrap text-sm">{it.e.note}</p>}
            <p className="mt-1 text-xs text-mute">
              {formatDateTime(it.e.occurred_at, ws.timezone)} · {it.e.source === "form" ? "via public form" : it.e.source === "api" ? "via API" : `logged by ${it.e.user_id ? memberName(it.e.user_id) : "system"}`}
              {!readOnly && it.e.source === "manual" && (
                <> · <button type="button" className="font-semibold text-ink underline-offset-2 hover:underline"
                  onClick={() => open(lead, { channel: it.e.channel, correctsEvent: { id: it.e.id, occurred_at: it.e.occurred_at, summary: `${channelLabel(it.e.channel)} — ${outcomeLabel(it.e.outcome)}` } })}>Correct this entry</button></>
              )}
            </p>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

// ---------------------------------------------------------------- Next action (tasks)
type Task = { id: string; type: string; title: string | null; due_at: string; status: string; kind: string; assignee_id: string | null; completed_at: string | null };

export function TasksPanel({ lead }: { lead: LeadCard }) {
  const { orgId, ws, me, can, readOnly } = useWorkspace();
  const { activeMembers, memberName } = useOrgData();
  const qc = useQueryClient();
  const [adding, setAdding] = React.useState(false);
  const q = useQuery({
    queryKey: ["lead", lead.id, "tasks"],
    queryFn: async () => {
      const { data, error } = await sb().from("tasks").select("id,type,title,due_at,status,kind,assignee_id,completed_at").eq("lead_id", lead.id).order("due_at", { ascending: true });
      if (error) throw error;
      return data as Task[];
    },
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["lead", lead.id] }); void qc.invalidateQueries({ queryKey: ["today", orgId] }); };
  async function patch(id: string, p: Record<string, unknown>, msg: string) {
    const { error } = await sb().from("tasks").update(p).eq("id", id);
    if (error) return toast.error(errorMessage(error));
    toast.success(msg);
    refresh();
  }
  const [now] = React.useState(() => Date.now());
  const open = (q.data ?? []).filter((t) => t.status === "open");
  const done = (q.data ?? []).filter((t) => t.status === "done").slice(-3);
  return (
    <Panel id="tasks" title="Next action" action={!readOnly && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden />Add</Button>}>
      {q.isLoading && <Skeleton className="h-10" />}
      {q.data && open.length === 0 && <p className="text-sm text-mute">No follow-up scheduled. Leads without a next step go quiet.</p>}
      <ul className="space-y-2">
        {open.map((t) => {
          const overdue = new Date(t.due_at).getTime() < now;
          return (
            <li key={t.id} className={cn("rounded-[5px] border p-3", overdue ? "border-red/50 bg-[#fff6f5]" : "border-line")}>
              <p className="text-sm font-semibold">{t.title ?? TASK_TYPES.find((x) => x.value === t.type)?.label}</p>
              <p className={cn("text-xs", overdue ? "font-semibold text-red" : "text-mute")}>{overdue ? "Overdue · " : ""}{formatDateTime(t.due_at, ws.timezone)} · {memberName(t.assignee_id)}</p>
              {!readOnly && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => patch(t.id, { status: "done" }, "Done")}><Check className="size-4" aria-hidden />Done</Button>
                  <Button size="sm" variant="ghost" onClick={() => patch(t.id, { due_at: new Date(Date.now() + 3600e3).toISOString() }, "Snoozed 1 h")}>+1 h</Button>
                  <Button size="sm" variant="ghost" onClick={() => patch(t.id, { due_at: tomorrow10(ws.timezone) }, "Snoozed to tomorrow")}>Tomorrow</Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {done.length > 0 && <p className="mt-3 text-xs text-mute">Recently done: {done.map((t) => t.title ?? t.type).join(", ")}</p>}
      {adding && <AddTaskDialog lead={lead} onClose={() => setAdding(false)} onSaved={refresh} canAssign={can("leads.assign")} members={activeMembers} meId={me.user_id} tz={ws.timezone} orgId={orgId} />}
    </Panel>
  );
}

function AddTaskDialog({ lead, onClose, onSaved, canAssign, members, meId, tz, orgId }: { lead: LeadCard; onClose: () => void; onSaved: () => void; canAssign: boolean; members: Array<{ user_id: string; name: string }>; meId: string; tz: string; orgId: string }) {
  const [type, setType] = React.useState("call");
  const [title, setTitle] = React.useState("");
  const [due, setDue] = React.useState(() => utcToZonedLocalInput(new Date(Date.now() + 3600e3), tz));
  const [assignee, setAssignee] = React.useState(lead.owner_id ?? meId);
  const [busy, setBusy] = React.useState(false);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} size="sm" title="Add follow-up" footer={
      <><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!due} onClick={async () => {
        setBusy(true);
        const { error } = await sb().from("tasks").insert({ org_id: orgId, lead_id: lead.id, type, title: title.trim() || null, due_at: zonedLocalToUtc(due, tz).toISOString(), assignee_id: canAssign ? assignee : meId, kind: "manual" });
        setBusy(false);
        if (error) return toast.error(errorMessage(error));
        toast.success("Follow-up added"); onSaved(); onClose();
      }}>Add</Button></>
    }>
      <div className="space-y-3">
        <Field label="Type" htmlFor="tk-type"><Select id="tk-type" value={type} onChange={(e) => setType(e.target.value)}>{TASK_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select></Field>
        <Field label="What to do (optional)" htmlFor="tk-title"><Input id="tk-title" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Due" htmlFor="tk-due"><Input id="tk-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        {canAssign && <Field label="Assign to" htmlFor="tk-as"><Select id="tk-as" value={assignee ?? ""} onChange={(e) => setAssignee(e.target.value)}>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</Select></Field>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Site visits
type VisitRow = { id: string; property_text: string; location_id: string | null; scheduled_at: string; agent_id: string | null; status: string; outcome_note: string | null };

export function VisitsPanel({ lead }: { lead: LeadCard }) {
  const { orgId, ws, me, readOnly } = useWorkspace();
  const { locations, locationName, memberName, activeMembers } = useOrgData();
  const qc = useQueryClient();
  const [edit, setEdit] = React.useState<VisitRow | "new" | null>(null);
  const q = useQuery({
    queryKey: ["lead", lead.id, "visits"],
    queryFn: async () => {
      const { data, error } = await sb().from("site_visits").select("id,property_text,location_id,scheduled_at,agent_id,status,outcome_note").eq("lead_id", lead.id).order("scheduled_at", { ascending: false });
      if (error) throw error;
      return data as VisitRow[];
    },
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["lead", lead.id] }); void qc.invalidateQueries({ queryKey: ["today", orgId] }); };
  return (
    <Panel id="visits" title="Site visits" action={!readOnly && <Button size="sm" variant="outline" onClick={() => setEdit("new")} data-testid="schedule-visit"><CalendarPlus className="size-4" aria-hidden />Schedule</Button>}>
      {q.isLoading && <Skeleton className="h-10" />}
      {q.data?.length === 0 && <p className="text-sm text-mute">No visits yet.</p>}
      <ul className="space-y-2">
        {q.data?.map((v) => (
          <li key={v.id} className="rounded-[5px] border border-line p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{v.property_text}</span>
              <Badge tone={v.status === "visited" ? "green" : v.status === "no_show" || v.status === "cancelled" ? "muted" : "outline"}>{VISIT_STATUSES.find((s) => s.value === v.status)?.label}</Badge>
            </div>
            <p className="text-xs text-mute">{formatDateTime(v.scheduled_at, ws.timezone)}{v.location_id ? ` · ${locationName(v.location_id)}` : ""} · {memberName(v.agent_id)}</p>
            {v.outcome_note && <p className="mt-1 text-sm">{v.outcome_note}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {!readOnly && <Button size="sm" variant="outline" onClick={() => setEdit(v)}>Update</Button>}
              <Button size="sm" variant="ghost" disabled={lead.consent_status === "withdrawn"} title={lead.consent_status === "withdrawn" ? "Consent withdrawn — messaging is blocked" : undefined}
                onClick={async () => { if (await copyText(visitConfirmationText({ name: lead.name, scheduled_at: v.scheduled_at, property_text: v.property_text, visit_location: v.location_id ? locationName(v.location_id) : null }, ws.timezone, me.profile.name, ws.name))) toast.success("Confirmation copied — paste it in WhatsApp"); }}>
                <Copy className="size-4" aria-hidden />Copy confirmation
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {edit && <VisitDialog lead={lead} visit={edit === "new" ? null : edit} locations={locations} members={activeMembers} onClose={() => setEdit(null)} onSaved={refresh} />}
    </Panel>
  );
}

function VisitDialog({ lead, visit, locations, members, onClose, onSaved }: { lead: LeadCard; visit: VisitRow | null; locations: Array<{ id: string; name: string }>; members: Array<{ user_id: string; name: string }>; onClose: () => void; onSaved: () => void }) {
  const { orgId, ws, me, can } = useWorkspace();
  const [property, setProperty] = React.useState(visit?.property_text ?? "");
  const [loc, setLoc] = React.useState(visit?.location_id ?? lead.preferred_location_ids?.[0] ?? "");
  const [when, setWhen] = React.useState(() => visit ? utcToZonedLocalInput(visit.scheduled_at, ws.timezone) : utcToZonedLocalInput(new Date(Date.now() + 86400e3), ws.timezone).slice(0, 11) + "11:00");
  const [agent, setAgent] = React.useState(visit?.agent_id ?? lead.owner_id ?? me.user_id);
  const [status, setStatus] = React.useState(visit?.status ?? "scheduled");
  const [note, setNote] = React.useState(visit?.outcome_note ?? "");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  async function save() {
    if (!property.trim()) return setErr("Describe the property or project");
    if (!when) return setErr("Pick a date and time");
    setBusy(true);
    const row = { property_text: property.trim(), location_id: loc || null, scheduled_at: zonedLocalToUtc(when, ws.timezone).toISOString(), agent_id: can("leads.assign") ? agent : (visit?.agent_id ?? me.user_id), status, outcome_note: note.trim() || null };
    const res = visit ? await sb().from("site_visits").update(row).eq("id", visit.id) : await sb().from("site_visits").insert({ ...row, org_id: orgId, lead_id: lead.id });
    setBusy(false);
    if (res.error) return setErr(errorMessage(res.error));
    toast.success(visit ? "Visit updated" : "Visit scheduled — reminder set 2 h before");
    onSaved(); onClose();
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={visit ? "Update site visit" : "Schedule site visit"} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save} data-testid="visit-save">Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Property / project" htmlFor="sv-prop" required className="sm:col-span-2"><Input id="sv-prop" maxLength={200} value={property} onChange={(e) => setProperty(e.target.value)} placeholder="e.g. Shree Residency, 2BHK, Flat 504" /></Field>
        <Field label="Location" htmlFor="sv-loc"><Select id="sv-loc" value={loc} onChange={(e) => setLoc(e.target.value)}><option value="">—</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
        <Field label="Date & time" htmlFor="sv-when" required><Input id="sv-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
        {can("leads.assign") && <Field label="Agent" htmlFor="sv-agent"><Select id="sv-agent" value={agent ?? ""} onChange={(e) => setAgent(e.target.value)}>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</Select></Field>}
        <Field label="Status" htmlFor="sv-status"><Select id="sv-status" value={status} onChange={(e) => setStatus(e.target.value)}>{VISIT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select></Field>
        <Field label="Outcome note" htmlFor="sv-note" className="sm:col-span-2"><Textarea id="sv-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      {status === "visited" && visit?.status !== "visited" && <p className="mt-3 text-xs text-mute">Marking Visited adds a “Visit” entry to the Contact Ledger.</p>}
      {err && <p role="alert" className="mt-3 text-sm font-medium text-red">{err}</p>}
    </Modal>
  );
}

// ---------------------------------------------------------------- Matching rivals
type RivalMatch = { id: string; price: number; currency: string; observed_at: string; source_type: string; bhk: string | null; area_sqft: number | null; agencies: { name: string } | null; locations: { name: string } | null };

export function MatchingRivalsPanel({ lead }: { lead: LeadCard }) {
  const { orgId, ws } = useWorkspace();
  const [includeStale, setIncludeStale] = React.useState(false);
  const enabled = !!lead.property_type && lead.preferred_location_ids.length > 0;
  const q = useQuery({
    queryKey: ["lead", lead.id, "rivals", includeStale],
    enabled,
    queryFn: async () => {
      const since = new Date(Date.now() - (includeStale ? 60 : 30) * 86400e3).toISOString().slice(0, 10);
      let query = sb().from("rival_listings").select("id,price,currency,observed_at,source_type,bhk,area_sqft,agencies(name),locations(name)")
        .eq("org_id", orgId).is("deleted_at", null).eq("status", "active").eq("property_type", lead.property_type!)
        .in("location_id", lead.preferred_location_ids).gte("observed_at", since).order("observed_at", { ascending: false }).limit(20);
      if (lead.bhk) query = query.eq("bhk", lead.bhk);
      const { data, error } = await query;
      if (error) throw error;
      return data as unknown as RivalMatch[];
    },
  });
  return (
    <Panel id="rivals" title="Matching rival listings" action={<Button asChild size="sm"><Link href={`/app/quote?lead=${lead.id}`}><FileText className="size-4" aria-hidden />Quote with evidence</Link></Button>}>
      {!enabled ? <p className="text-sm text-mute">Add a property type and preferred locations to this lead to see matching rival asks.</p> : (
        <>
          <Toggle checked={includeStale} onChange={setIncludeStale} label={<span className="text-sm">Include entries older than 30 days</span>} />
          {q.isLoading && <Skeleton className="h-10" />}
          {q.data?.length === 0 && <p className="text-sm text-mute">No {lead.bhk ? `${lead.bhk} BHK ` : ""}{propertyTypeLabel(lead.property_type)} entries in these pockets in the last {includeStale ? 60 : 30} days.</p>}
          <ul className="mt-2 divide-y divide-line-soft">
            {q.data?.map((r) => {
              const fr = freshness(r.observed_at, new Date(), ws.timezone);
              return (
                <li key={r.id} className={cn("flex flex-wrap items-center justify-between gap-2 py-2 text-sm", fr === "stale" && "text-mute-2")}>
                  <span><strong>{r.agencies?.name}</strong> · {r.locations?.name}{r.bhk ? ` · ${bhkLabel(r.bhk)}` : ""}</span>
                  <span className="tabular font-semibold">{formatMoney(r.price, r.currency)}</span>
                  <span className={cn("w-full text-xs", fr === "aging" ? "text-amber" : "text-mute")}>seen {formatCalendarDate(r.observed_at)} ({ageInDays(r.observed_at, new Date(), ws.timezone)} d ago) · {sourceTypeLabel(r.source_type)}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- Quotes
export function QuotesPanel({ lead }: { lead: LeadCard }) {
  const { ws } = useWorkspace();
  const q = useQuery({
    queryKey: ["lead", lead.id, "quotes"],
    queryFn: async () => {
      const { data, error } = await sb().from("quotes").select("id,quoted,median,currency,created_at,property_type,bhk,share_token,share_expires_at,share_revoked_at").eq("lead_id", lead.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Array<{ id: string; quoted: number; median: number | null; currency: string; created_at: string; property_type: string; bhk: string | null; share_token: string | null; share_expires_at: string | null; share_revoked_at: string | null }>;
    },
  });
  return (
    <Panel id="quotes" title="Quotes">
      {q.data?.length === 0 && <p className="text-sm text-mute">No quotes yet.</p>}
      <ul className="divide-y divide-line-soft">
        {q.data?.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>{[bhkLabel(x.bhk), propertyTypeLabel(x.property_type)].filter(Boolean).join(" ")} · <span className="tabular font-semibold">{formatMoney(x.quoted, x.currency)}</span>{x.median ? <span className="text-mute"> vs median {formatMoney(x.median, x.currency)}</span> : null}</span>
            <span className="flex items-center gap-3 text-xs text-mute">{formatDateTime(x.created_at, ws.timezone)}
              <a className="font-semibold text-ink underline" href={`/api/quotes/${x.id}/pdf`} target="_blank" rel="noopener">PDF</a>
              <Link className="font-semibold text-ink underline" href={`/app/quote?id=${x.id}`}>Open</Link>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------- Consent
type Consent = { id: string; purpose: string; channel: string; text_version: number | null; given_at: string; withdrawn_at: string | null; evidence: string | null };

export function ConsentPanel({ lead }: { lead: LeadCard }) {
  const { orgId, ws, me, readOnly } = useWorkspace();
  const qc = useQueryClient();
  const [channel, setChannel] = React.useState("call");
  const [adding, setAdding] = React.useState(false);
  const [withdraw, setWithdraw] = React.useState<Consent | null>(null);
  const [busy, setBusy] = React.useState(false);
  const q = useQuery({
    queryKey: ["lead", lead.id, "consents"],
    queryFn: async () => {
      const { data, error } = await sb().from("consents").select("id,purpose,channel,text_version,given_at,withdrawn_at,evidence").eq("lead_id", lead.id).order("given_at", { ascending: false });
      if (error) throw error;
      return data as Consent[];
    },
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["lead", lead.id] }); void qc.invalidateQueries({ queryKey: ["leads", orgId] }); };
  return (
    <Panel id="consent" title="Consent" action={!readOnly && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><ShieldCheck className="size-4" aria-hidden />Record</Button>}>
      <p className="mb-3 text-sm">
        Status: <Badge tone={lead.consent_status === "given" ? "green" : lead.consent_status === "withdrawn" ? "red" : "muted"}>{lead.consent_status === "given" ? "Consent given" : lead.consent_status === "withdrawn" ? "Withdrawn — messaging blocked" : "No consent recorded"}</Badge>
      </p>
      <ul className="space-y-2">
        {q.data?.map((c) => (
          <li key={c.id} className="rounded-[5px] border border-line p-3 text-sm">
            <p><strong>{c.channel.replace("_", " ")}</strong> · notice v{c.text_version ?? "—"} · {formatDateTime(c.given_at, ws.timezone)}</p>
            <p className="text-xs text-mute">Purpose: contacting about matching properties{c.evidence ? ` · ${c.evidence}` : ""}</p>
            {c.withdrawn_at ? <p className="mt-1 text-xs font-semibold text-red">Withdrawn {formatDateTime(c.withdrawn_at, ws.timezone)}</p> : !readOnly && (
              <Button size="sm" variant="ghost" className="mt-1" onClick={() => setWithdraw(c)}><ShieldOff className="size-4" aria-hidden />Record withdrawal</Button>
            )}
          </li>
        ))}
      </ul>
      {adding && (
        <Modal open onOpenChange={(o) => !o && setAdding(false)} size="sm" title="Record consent" description="Only record consent the lead actually gave you." footer={
          <><Button variant="outline" onClick={() => setAdding(false)}>Cancel</Button><Button loading={busy} onClick={async () => {
            setBusy(true);
            const { error } = await sb().from("consents").insert({ org_id: orgId, lead_id: lead.id, channel, text_version: ws.settings.consent_text_version ?? 1, recorded_by: me.user_id, evidence: "Recorded by agent" });
            setBusy(false);
            if (error) return toast.error(errorMessage(error));
            toast.success("Consent recorded"); setAdding(false); refresh();
          }}>Record</Button></>
        }>
          <Field label="How did they agree?" htmlFor="cs-ch"><Select id="cs-ch" value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="call">On a call</option><option value="whatsapp">On WhatsApp</option><option value="in_person">In person</option><option value="email">By email</option><option value="other">Other</option>
          </Select></Field>
        </Modal>
      )}
      <Confirm open={!!withdraw} onOpenChange={(o) => !o && setWithdraw(null)} destructive loading={busy} title="Record consent withdrawal?"
        description="WhatsApp and message templates are blocked for this lead from now on. This is permanent; record new consent if they opt in again."
        confirmLabel="Record withdrawal" onConfirm={async () => {
          if (!withdraw) return;
          setBusy(true);
          const { error } = await sb().from("consents").update({ withdrawn_at: new Date().toISOString() }).eq("id", withdraw.id);
          setBusy(false);
          if (error) return toast.error(errorMessage(error));
          toast.success("Withdrawal recorded"); setWithdraw(null); refresh();
        }} />
    </Panel>
  );
}

// ---------------------------------------------------------------- Activity (audit)
export function ActivityPanel({ lead }: { lead: LeadCard }) {
  const { ws } = useWorkspace();
  const { memberName } = useOrgData();
  const q = useQuery({
    queryKey: ["lead", lead.id, "audit"],
    queryFn: async () => {
      const { data, error } = await sb().from("audit_log").select("id,action,actor_label,diff,at,actor_id").eq("entity_id", lead.id).order("at", { ascending: false }).limit(50);
      if (error) throw error;
      return data as Array<{ id: number; action: string; actor_label: string | null; diff: Record<string, unknown> | null; at: string; actor_id: string | null }>;
    },
  });
  const describe = (a: { action: string; diff: Record<string, unknown> | null }) => {
    if (a.action === "lead.reassign") return `Reassigned from ${memberName(a.diff?.from as string)} to ${memberName(a.diff?.to as string)}`;
    if (a.action === "stage.change") return "Stage changed";
    if (a.action === "consent.change") return `Consent ${a.diff?.from} → ${a.diff?.to}`;
    if (a.action === "lead.merge") return "Merged a duplicate into this lead";
    if (a.action === "lead.delete") return "Deleted";
    return a.action;
  };
  return (
    <Panel id="activity" title="Activity">
      {q.data?.length === 0 && <p className="text-sm text-mute">No audited changes yet.</p>}
      <ul className="space-y-2 text-sm">
        {q.data?.map((a) => <li key={a.id}><span className="font-medium">{describe(a)}</span> <span className="text-xs text-mute">· {a.actor_label ?? "system"} · {formatRelative(a.at)} ({formatDateTime(a.at, ws.timezone)})</span></li>)}
      </ul>
    </Panel>
  );
}
