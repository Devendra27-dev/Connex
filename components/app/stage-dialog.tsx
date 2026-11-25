"use client";
import * as React from "react";
import { toast } from "sonner";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { MoneyInput } from "@/components/ui/inputs";
import { PROPERTY_TYPES } from "@/lib/labels";
import { todayYmd } from "@/lib/time";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/utils";
import { useOrgData, useWorkspace, type Stage } from "./workspace";

export type StageLead = {
  id: string;
  name: string;
  stage_id: string;
  updated_at: string;
  property_type?: string | null;
  preferred_location_ids?: string[];
  budget_max?: number | null;
};

export function StageChangeDialog({ lead, to, onClose, onDone }: { lead: StageLead; to: Stage; onClose: () => void; onDone: () => void }) {
  const { ws } = useWorkspace();
  const { reasons, locations, stageById } = useOrgData();
  const tz = ws.timezone;
  const [reason, setReason] = React.useState("");
  const [note, setNote] = React.useState("");
  const [lostReason, setLostReason] = React.useState("");
  const [revive, setRevive] = React.useState("");
  const [won, setWon] = React.useState({
    price: lead.budget_max ?? null,
    listed: null as number | null,
    type: lead.property_type ?? "",
    loc: lead.preferred_location_ids?.[0] ?? "",
    date: todayYmd(tz),
  });
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const from = stageById(lead.stage_id);

  async function submit() {
    setErr(null);
    const payload: Record<string, unknown> = { reason: note || reason || null };
    if (to.kind === "lost") {
      if (!lostReason) return setErr("Choose a lost reason");
      Object.assign(payload, { lost_reason_id: lostReason, lost_note: note });
    }
    if (to.kind === "won") {
      if (!won.price || !won.type || !won.loc || !won.date) return setErr("Agreed price, property type, location and date are required");
      Object.assign(payload, { won_price: won.price, won_listed_price: won.listed, won_property_type: won.type, won_location_id: won.loc, won_at: won.date });
    }
    if (to.kind === "dormant" && revive) payload.revive_at = revive;
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("change_stage", { p_lead_id: lead.id, p_stage_id: to.id, p_payload: payload, p_expected_updated_at: lead.updated_at });
    setBusy(false);
    if (error) {
      const msg = error.code === "40001" ? "This lead changed since you loaded it — reload and try again." : errorMessage(error);
      setErr(msg);
      toast.error(msg);
      return;
    }
    toast.success(`${lead.name} moved to ${to.label}`);
    onDone();
    onClose();
  }

  const title = to.kind === "won" ? "Closing details" : to.kind === "lost" ? "Why was it lost?" : `Move to ${to.label}?`;
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={`${lead.name}: ${from?.label ?? ""} → ${to.label}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={busy} variant={to.kind === "lost" ? "red" : "primary"} data-testid="stage-confirm">
            {to.kind === "won" ? "Mark won" : to.kind === "lost" ? "Mark lost" : "Move"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {to.kind === "won" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Agreed price" htmlFor="sd-price" required><MoneyInput id="sd-price" value={won.price} currency={ws.currency} onChange={(v) => setWon((w) => ({ ...w, price: v }))} required /></Field>
            <Field label="Listed price (optional)" htmlFor="sd-listed"><MoneyInput id="sd-listed" value={won.listed} currency={ws.currency} onChange={(v) => setWon((w) => ({ ...w, listed: v }))} /></Field>
            <Field label="Property type" htmlFor="sd-type" required>
              <Select id="sd-type" value={won.type} onChange={(e) => setWon((w) => ({ ...w, type: e.target.value }))}>
                <option value="">Choose…</option>
                {PROPERTY_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
            </Field>
            <Field label="Micro-location" htmlFor="sd-loc" required>
              <Select id="sd-loc" value={won.loc} onChange={(e) => setWon((w) => ({ ...w, loc: e.target.value }))}>
                <option value="">Choose…</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </Select>
            </Field>
            <Field label="Closed on" htmlFor="sd-date" required><Input id="sd-date" type="date" max={todayYmd(tz)} value={won.date} onChange={(e) => setWon((w) => ({ ...w, date: e.target.value }))} /></Field>
          </div>
        )}
        {to.kind === "lost" && (
          <Field label="Lost reason" htmlFor="sd-lost" required>
            <Select id="sd-lost" value={lostReason} onChange={(e) => setLostReason(e.target.value)}>
              <option value="">Choose…</option>
              {reasons.filter((r) => r.kind === "lost" && !r.archived).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </Select>
          </Field>
        )}
        {to.kind === "dormant" && (
          <Field label="Revive on (optional)" htmlFor="sd-revive" hint="The lead shows up in Today's revival list on this date.">
            <Input id="sd-revive" type="date" min={todayYmd(tz)} value={revive} onChange={(e) => setRevive(e.target.value)} />
          </Field>
        )}
        {to.kind === "won" && reasons.some((r) => r.kind === "win") && (
          <Field label="Why did we win? (optional)" htmlFor="sd-win">
            <Select id="sd-win" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">—</option>
              {reasons.filter((r) => r.kind === "win" && !r.archived).map((r) => <option key={r.id} value={r.label}>{r.label}</option>)}
            </Select>
          </Field>
        )}
        <Field label={to.kind === "lost" ? "Note (optional)" : "Reason / note (optional)"} htmlFor="sd-note">
          <Textarea id="sd-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {err && <p role="alert" className="text-sm font-medium text-red">{err}</p>}
      </div>
    </Modal>
  );
}
