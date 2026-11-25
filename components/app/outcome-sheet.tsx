"use client";
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Flame } from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Chips } from "@/components/ui/misc";
import { Field, Input, Select, Textarea, Toggle } from "@/components/ui/form";
import { MoneyInput } from "@/components/ui/inputs";
import { CHANNELS, OUTCOMES, PROPERTY_TYPES } from "@/lib/labels";
import { followupPresets, formatDateTime, todayYmd, utcToZonedLocalInput, zonedLocalToUtc } from "@/lib/time";
import { formatPhone } from "@/lib/phone";
import { supabaseBrowser } from "@/lib/supabase/client";
import { enqueue, isNetworkError } from "@/lib/offline-queue";
import { errorMessage, uuid } from "@/lib/utils";
import { useOrgData, useWorkspace } from "./workspace";

export type OutcomeLead = {
  id: string;
  name: string;
  phone_e164: string;
  stage_id: string;
  is_hot?: boolean;
  consent_status?: string;
  owner_id?: string | null;
};
type OpenOpts = { channel?: string; outcome?: string; correctsEvent?: { id: string; occurred_at: string; summary: string } };

const Ctx = React.createContext<{ open: (lead: OutcomeLead, opts?: OpenOpts) => void } | null>(null);
export function useOutcome() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error("useOutcome outside OutcomeProvider");
  return c;
}

export function OutcomeProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<{ lead: OutcomeLead; opts: OpenOpts; key: number } | null>(null);
  const open = React.useCallback((lead: OutcomeLead, opts: OpenOpts = {}) => setState({ lead, opts, key: Date.now() }), []);
  return (
    <Ctx.Provider value={{ open }}>
      {children}
      {state && <OutcomeSheet key={state.key} lead={state.lead} opts={state.opts} onClose={() => setState(null)} />}
    </Ctx.Provider>
  );
}

function OutcomeSheet({ lead, opts, onClose }: { lead: OutcomeLead; opts: OpenOpts; onClose: () => void }) {
  const { ws, orgId, readOnly } = useWorkspace();
  const { stages, reasons, locations, stageById } = useOrgData();
  const qc = useQueryClient();
  const tz = ws.timezone;
  const [open, setOpen] = React.useState(true);
  const [channel, setChannel] = React.useState(opts.channel ?? "call");
  const [outcome, setOutcome] = React.useState<string | null>(opts.outcome ?? null);
  const [note, setNote] = React.useState("");
  const [followKey, setFollowKey] = React.useState<string | null>(null);
  const [customFollow, setCustomFollow] = React.useState("");
  const [hot, setHot] = React.useState(!!lead.is_hot);
  const [stageId, setStageId] = React.useState<string>("");
  const [markInvalid, setMarkInvalid] = React.useState(false);
  const [lostReason, setLostReason] = React.useState("");
  const [lostNote, setLostNote] = React.useState("");
  const [reviveAt, setReviveAt] = React.useState("");
  const [won, setWon] = React.useState<{ price: number | null; listed: number | null; type: string; loc: string; date: string }>({
    price: null, listed: null, type: "", loc: "", date: todayYmd(tz),
  });
  const [more, setMore] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const presets = React.useMemo(() => followupPresets(new Date(), tz), [tz]);
  const currentStage = stageById(lead.stage_id);
  const targetStage = stageById(stageId);
  const lostStage = stages.find((s) => s.kind === "lost");
  const dormantStage = stages.find((s) => s.kind === "dormant");
  const outcomesForChannel = channel === "whatsapp" || channel === "sms" || channel === "email"
    ? OUTCOMES.filter((o) => ["message_sent", "message_replied", "interested", "not_interested", "visit_booked", "wrong_number"].includes(o.value))
    : channel === "note" ? [] : OUTCOMES.filter((o) => !["message_sent", "message_replied"].includes(o.value));
  const consentBlocked = lead.consent_status === "withdrawn" && (channel === "whatsapp" || channel === "sms") && outcome === "message_sent";

  function close() {
    setOpen(false);
    setTimeout(onClose, 150);
  }

  function followAt(): Date | null {
    if (followKey === "custom") return customFollow ? zonedLocalToUtc(customFollow, tz) : null;
    return presets.find((p) => p.key === followKey)?.at ?? null;
  }

  async function save() {
    setErr(null);
    if (readOnly) return setErr("This workspace is read-only.");
    if (channel !== "note" && !outcome) return setErr("Pick an outcome");
    if (channel === "note" && !note.trim()) return setErr("Write the note");
    if (consentBlocked) return setErr("This lead withdrew consent — messaging is blocked.");
    if (followKey === "custom" && !customFollow) return setErr("Pick a date and time for the follow-up");
    const kind = targetStage?.kind;
    if (kind === "lost" && !lostReason) return setErr("Choose a lost reason");
    if (kind === "won" && (!won.price || !won.type || !won.loc || !won.date)) return setErr("Closing details: agreed price, property type, location and date are required");

    const payload: Record<string, unknown> = {
      p_id: uuid(),
      p_lead_id: lead.id,
      p_channel: channel,
      p_outcome: channel === "note" ? null : outcome,
      p_note: note.trim() || null,
      p_next_followup_at: followAt()?.toISOString() ?? null,
      p_is_hot: hot !== !!lead.is_hot ? hot : null,
      p_stage_id: stageId || null,
      p_stage_payload: {
        ...(markInvalid ? { mark_invalid: true } : {}),
        ...(kind === "lost" ? { lost_reason_id: lostReason, lost_note: lostNote } : {}),
        ...(kind === "dormant" && reviveAt ? { revive_at: reviveAt } : {}),
        ...(kind === "won"
          ? { won_price: won.price, won_listed_price: won.listed, won_property_type: won.type, won_location_id: won.loc, won_at: won.date }
          : {}),
      },
      p_corrects_event_id: opts.correctsEvent?.id ?? null,
      p_followup_type: channel === "whatsapp" ? "whatsapp" : "call",
    };

    setSaving(true);
    // optimistic: drop the lead from the red queues immediately
    const todayKeys = qc.getQueriesData({ queryKey: ["today", orgId] });
    if (channel !== "note") {
      qc.setQueriesData({ queryKey: ["today", orgId] }, (old: unknown) => {
        if (!old || typeof old !== "object") return old;
        const o = old as Record<string, unknown>;
        const strip = (k: string) => (Array.isArray(o[k]) ? (o[k] as Array<{ id: string }>).filter((x) => x.id !== lead.id) : o[k]);
        const removed = Array.isArray(o.not_contacted) && (o.not_contacted as Array<{ id: string }>).some((x) => x.id === lead.id);
        return { ...o, not_contacted: strip("not_contacted"), awaiting_contact: strip("awaiting_contact"),
          not_contacted_count: removed ? Math.max(0, Number(o.not_contacted_count ?? 0) - 1) : o.not_contacted_count };
      });
    }
    try {
      const { error } = await supabaseBrowser().rpc("log_contact_event", payload);
      if (error) throw error;
      toast.success(opts.correctsEvent ? "Correction logged" : "Logged");
      close();
    } catch (e) {
      if (isNetworkError(e)) {
        await enqueue({ id: payload.p_id as string, kind: "contact_event", payload });
        toast.message("Saved offline", { description: "It will sync when you're back online." });
        close();
      } else {
        todayKeys.forEach(([k, v]) => qc.setQueryData(k, v)); // rollback
        setErr(errorMessage(e));
        toast.error(errorMessage(e));
      }
    } finally {
      setSaving(false);
      void qc.invalidateQueries({ queryKey: ["today", orgId] });
      void qc.invalidateQueries({ queryKey: ["lead", lead.id] });
      void qc.invalidateQueries({ queryKey: ["leads", orgId] });
      void qc.invalidateQueries({ queryKey: ["dashboard", orgId] });
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && close()}
      title={opts.correctsEvent ? `Correct entry · ${lead.name}` : `Log contact · ${lead.name}`}
      description={opts.correctsEvent ? `Adds a new linked entry correcting: ${opts.correctsEvent.summary} (${formatDateTime(opts.correctsEvent.occurred_at, tz)}). The original stays in the ledger.` : `${formatPhone(lead.phone_e164)} · ${currentStage?.label ?? ""}`}
      footer={
        <>
          <Button variant="outline" onClick={close}>Cancel</Button>
          <Button onClick={save} loading={saving} disabled={readOnly} data-testid="outcome-save">Save</Button>
        </>
      }
    >
      <div className="space-y-5">
        <section aria-label="Channel">
          <p className="mb-2 text-[13px] font-semibold">Channel</p>
          <Chips ariaLabel="Channel" options={CHANNELS} value={channel} onChange={(v) => { setChannel(v); setOutcome(null); }} />
        </section>
        {channel !== "note" && (
          <section aria-label="Outcome">
            <p className="mb-2 text-[13px] font-semibold">Outcome</p>
            <Chips ariaLabel="Outcome" options={outcomesForChannel} value={outcome} onChange={(v) => {
              setOutcome(v);
              if (v === "not_interested" && lostStage) setStageId(lostStage.id);
              if (v === "visit_booked") setFollowKey((k) => k ?? null);
            }} />
          </section>
        )}
        {outcome === "wrong_number" && (
          <div className="rounded-[5px] border border-line bg-wash p-3">
            <Toggle checked={markInvalid} onChange={setMarkInvalid} label="Flag this lead as invalid (wrong number)" />
          </div>
        )}
        {outcome === "not_interested" && (
          <div className="space-y-3 rounded-[5px] border border-line bg-wash p-3">
            <p className="text-sm font-semibold">Close this lead?</p>
            <div className="flex flex-wrap gap-2">
              {lostStage && <Button size="sm" variant={stageId === lostStage.id ? "primary" : "outline"} onClick={() => setStageId(lostStage.id)}>Mark Lost</Button>}
              {dormantStage && <Button size="sm" variant={stageId === dormantStage.id ? "primary" : "outline"} onClick={() => setStageId(dormantStage.id)}>Move to Dormant</Button>}
              <Button size="sm" variant={!stageId ? "primary" : "outline"} onClick={() => setStageId("")}>Keep stage</Button>
            </div>
          </div>
        )}
        {consentBlocked && <p role="alert" className="text-sm font-medium text-red">This lead withdrew consent. Messaging is blocked.</p>}

        <section aria-label="Next follow-up">
          <p className="mb-2 text-[13px] font-semibold">Next follow-up <span className="font-normal text-mute">(optional)</span></p>
          <Chips
            ariaLabel="Next follow-up"
            options={[...presets.map((p) => ({ value: p.key, label: p.label })), { value: "custom", label: "Pick…" }]}
            value={followKey}
            onChange={(v) => setFollowKey(v === followKey ? null : v)}
          />
          {followKey === "custom" && (
            <Input className="mt-2" type="datetime-local" aria-label="Follow-up date and time" value={customFollow}
              min={utcToZonedLocalInput(new Date(), tz)} onChange={(e) => setCustomFollow(e.target.value)} />
          )}
        </section>

        <button type="button" className="text-sm font-semibold underline underline-offset-4" onClick={() => setMore((m) => !m)} aria-expanded={more}>
          {more ? "Fewer options" : "Note, hot flag, stage…"}
        </button>
        {(more || channel === "note" || targetStage) && (
          <div className="space-y-4">
            <Field label="Note" htmlFor="oc-note" hint={`${note.length}/1000`}>
              <Textarea id="oc-note" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened? What did they ask for?" />
            </Field>
            <Toggle checked={hot} onChange={setHot} label={<span className="inline-flex items-center gap-1.5"><Flame className="size-4 text-red" aria-hidden />Hot lead</span>} />
            <Field label="Change stage" htmlFor="oc-stage">
              <Select id="oc-stage" value={stageId} onChange={(e) => setStageId(e.target.value)}>
                <option value="">Keep “{currentStage?.label}”</option>
                {stages.filter((s) => s.id !== lead.stage_id).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </Select>
            </Field>
          </div>
        )}
        {targetStage?.kind === "lost" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Lost reason" htmlFor="oc-lost" required>
              <Select id="oc-lost" value={lostReason} onChange={(e) => setLostReason(e.target.value)}>
                <option value="">Choose…</option>
                {reasons.filter((r) => r.kind === "lost" && !r.archived).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </Select>
            </Field>
            <Field label="Lost note" htmlFor="oc-lostnote"><Input id="oc-lostnote" maxLength={500} value={lostNote} onChange={(e) => setLostNote(e.target.value)} /></Field>
          </div>
        )}
        {targetStage?.kind === "dormant" && (
          <Field label="Revive on (optional)" htmlFor="oc-revive"><Input id="oc-revive" type="date" value={reviveAt} min={todayYmd(tz)} onChange={(e) => setReviveAt(e.target.value)} /></Field>
        )}
        {targetStage?.kind === "won" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Agreed price" htmlFor="oc-won-price" required><MoneyInput id="oc-won-price" value={won.price} currency={ws.currency} onChange={(v) => setWon((w) => ({ ...w, price: v }))} required /></Field>
            <Field label="Listed price" htmlFor="oc-won-listed"><MoneyInput id="oc-won-listed" value={won.listed} currency={ws.currency} onChange={(v) => setWon((w) => ({ ...w, listed: v }))} /></Field>
            <Field label="Property type" htmlFor="oc-won-type" required>
              <Select id="oc-won-type" value={won.type} onChange={(e) => setWon((w) => ({ ...w, type: e.target.value }))}>
                <option value="">Choose…</option>
                {PROPERTY_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
            </Field>
            <Field label="Micro-location" htmlFor="oc-won-loc" required>
              <Select id="oc-won-loc" value={won.loc} onChange={(e) => setWon((w) => ({ ...w, loc: e.target.value }))}>
                <option value="">Choose…</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </Select>
            </Field>
            <Field label="Closed on" htmlFor="oc-won-date" required><Input id="oc-won-date" type="date" max={todayYmd(tz)} value={won.date} onChange={(e) => setWon((w) => ({ ...w, date: e.target.value }))} /></Field>
          </div>
        )}
        {err && <p role="alert" className="text-sm font-medium text-red">{err}</p>}
        <p className="text-xs text-mute">Entries are permanent and labelled “logged by you”. Mistakes are fixed with a correcting entry.</p>
      </div>
    </Modal>
  );
}
