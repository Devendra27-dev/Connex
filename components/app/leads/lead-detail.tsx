"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Flame, Pencil, Trash2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatCalendarDate, formatDateTime, slaChip } from "@/lib/time";
import { PURPOSES, TIMELINES, bhkLabel, labelOf, propertyTypeLabel } from "@/lib/labels";
import { cn, errorMessage } from "@/lib/utils";
import { useIsDesktop } from "@/lib/use-media";
import { Button } from "@/components/ui/button";
import { Select, Toggle } from "@/components/ui/form";
import { Confirm } from "@/components/ui/dialog";
import { Badge, ErrorState, NoPermission, SkeletonRows, Tabs } from "@/components/ui/misc";
import { useOrgData, useWorkspace } from "../workspace";
import { ContactButtons } from "../contact-buttons";
import { useLeadForm, type EditableLead } from "../lead-form";
import { StageChangeDialog } from "../stage-dialog";
import type { LeadCard } from "../today";
import { ActivityPanel, ConsentPanel, LedgerPanel, MatchingRivalsPanel, Panel, QuotesPanel, TasksPanel, VisitsPanel } from "./lead-panels";

type FullLead = LeadCard & EditableLead & {
  won_price: number | null; won_listed_price: number | null; won_property_type: string | null; won_location_id: string | null; won_at: string | null;
  lost_reason_id: string | null; lost_note: string | null; revive_at: string | null; dormant_since: string | null; first_response_at: string | null; deleted_at: string | null;
};

export function LeadDetail({ id }: { id: string }) {
  const { orgId, can, readOnly, ws } = useWorkspace();
  const { stages, activeMembers, stageById, locationName, reasons } = useOrgData();
  const { openEdit } = useLeadForm();
  const qc = useQueryClient();
  const router = useRouter();
  const [stageTo, setStageTo] = React.useState<string | null>(null);
  const [del, setDel] = React.useState(false);
  const [tab, setTab] = React.useState<"ledger" | "next" | "details" | "market" | "privacy">("ledger");
  const desktop = useIsDesktop();
  const q = useQuery({
    queryKey: ["lead", id],
    queryFn: async () => {
      const { data, error } = await supabaseBrowser().from("lead_cards").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as FullLead | null;
    },
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["lead", id] });
    void qc.invalidateQueries({ queryKey: ["leads", orgId] });
    void qc.invalidateQueries({ queryKey: ["today", orgId] });
  };
  async function patch(p: Record<string, unknown>, msg: string) {
    const l = q.data!;
    const { data, error } = await supabaseBrowser().from("leads").update(p).eq("id", id).eq("updated_at", l.updated_at).select("id");
    if (error) return toast.error(errorMessage(error));
    if (!data?.length) { toast.error("This lead changed, reload"); return refresh(); }
    toast.success(msg);
    refresh();
  }

  if (q.isLoading) return <SkeletonRows rows={6} />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const l = q.data;
  if (!l) return <NoPermission what="this lead (it may belong to another agent, or it was deleted)" />;
  const stage = stageById(l.stage_id);
  const target = stages.find((s) => s.id === stageTo);
  const chip = stage?.kind === "open" && !l.last_contacted_at ? slaChip({ ...l, stage_kind: "open" }, { sla_hours: ws.settings.sla_hours, no_contact_days: ws.settings.no_contact_days, dormant_days: ws.settings.dormant_days }) : null;
  const deleted = !!l.deleted_at;

  const details = (
    <Panel id="details" title="Details" action={!readOnly && !deleted && <Button size="sm" variant="outline" onClick={() => openEdit(l)}><Pencil className="size-4" aria-hidden />Edit</Button>}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        {[
          ["Phone", formatPhone(l.phone_e164)], ["Alt phone", l.alt_phone_e164 ? formatPhone(l.alt_phone_e164) : "—"],
          ["Email", l.email ?? "—"], ["Source", l.source_name ?? "—"],
          ["Purpose", labelOf(PURPOSES, l.purpose)], ["Requirement", [bhkLabel(l.bhk), propertyTypeLabel(l.property_type)].filter((x) => x && x !== "—").join(" ") || "—"],
          ["Budget", l.budget_min || l.budget_max ? `${formatMoney(l.budget_min ?? l.budget_max, l.currency)} – ${formatMoney(l.budget_max ?? l.budget_min, l.currency)}` : "—"],
          ["Timeline", labelOf(TIMELINES, l.timeline)],
          ["Preferred pockets", l.preferred_location_ids.map(locationName).join(", ") || "—"], ["Tags", l.tags.join(", ") || "—"],
          ["Created", formatDateTime(l.created_at, ws.timezone)], ["First response", l.first_response_at ? formatDateTime(l.first_response_at, ws.timezone) : "—"],
        ].map(([k, v]) => (
          <div key={k} className="min-w-0"><dt className="text-xs text-mute">{k}</dt><dd className="break-words">{v}</dd></div>
        ))}
        {stage?.kind === "won" && <div className="col-span-2 rounded bg-[#e6f3ec] p-2"><dt className="text-xs text-green">Closed won</dt><dd>{formatMoney(l.won_price, l.currency)} agreed{l.won_listed_price ? ` (listed ${formatMoney(l.won_listed_price, l.currency)})` : ""} · {propertyTypeLabel(l.won_property_type)} · {locationName(l.won_location_id)} · {formatCalendarDate(l.won_at)}</dd></div>}
        {stage?.kind === "lost" && <div className="col-span-2 rounded bg-wash p-2"><dt className="text-xs text-mute">Lost reason</dt><dd>{reasons.find((r) => r.id === l.lost_reason_id)?.label ?? "—"}{l.lost_note ? ` — ${l.lost_note}` : ""}</dd></div>}
        {stage?.kind === "dormant" && l.revive_at && <div className="col-span-2"><dt className="text-xs text-mute">Revive on</dt><dd>{formatCalendarDate(l.revive_at)}</dd></div>}
      </dl>
      {l.notes && <div className="mt-4 border-t border-line-soft pt-3"><p className="text-xs text-mute">Notes</p><p className="whitespace-pre-wrap text-sm">{l.notes}</p></div>}
    </Panel>
  );

  return (
    <div className="pb-20 md:pb-0">
      <Link href="/app/leads" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-mute hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Leads</Link>
      {deleted && <p role="status" className="mb-3 rounded-[5px] bg-wash p-3 text-sm">This lead was deleted. It is kept for history and hidden from lists.</p>}
      <header className="mb-5 rounded-[6px] border border-line p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{l.name}</h1>
              {l.is_hot && <Flame className="size-5 text-red" aria-label="Hot lead" />}
              {chip && <Badge tone={chip.tone === "red" ? "red" : "outline"}>{chip.text}</Badge>}
              {l.is_invalid && <Badge tone="muted">Invalid number</Badge>}
              <Badge tone={l.consent_status === "given" ? "green" : l.consent_status === "withdrawn" ? "red" : "muted"}>{l.consent_status === "given" ? "Consent given" : l.consent_status === "withdrawn" ? "Consent withdrawn" : "No consent recorded"}</Badge>
            </div>
            <p className="tabular mt-1 text-[15px]">{formatPhone(l.phone_e164)}<span className="text-mute"> · {l.last_contacted_at ? `last contact ${formatDateTime(l.last_contacted_at, ws.timezone)}${l.last_contacted_by_name ? ` by ${l.last_contacted_by_name}` : ""}` : "never contacted"}</span></p>
            {(l.budget_min || l.budget_max) && <p className="tabular mt-0.5 text-sm text-mute">Budget {formatMoney(l.budget_min ?? l.budget_max, l.currency)} – {formatMoney(l.budget_max ?? l.budget_min, l.currency)}</p>}
          </div>
          {!deleted && desktop && <ContactButtons lead={l} property={[bhkLabel(l.bhk), propertyTypeLabel(l.property_type)].filter((x) => x && x !== "—").join(" ") || undefined} />}
        </div>
        {!deleted && (
          <div className="mt-4 grid gap-3 border-t border-line-soft pt-4 sm:grid-cols-3">
            <label className="text-xs font-semibold text-mute">Stage
              <Select className="mt-1 h-10 text-sm text-ink" value={l.stage_id} disabled={readOnly} onChange={(e) => setStageTo(e.target.value)} data-testid="stage-select">
                {stages.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </Select>
            </label>
            <label className="text-xs font-semibold text-mute">Owner
              <Select className="mt-1 h-10 text-sm text-ink" value={l.owner_id ?? ""} disabled={readOnly || !can("leads.assign")}
                onChange={(e) => patch({ owner_id: e.target.value || null }, "Owner updated")}>
                <option value="">Unassigned</option>
                {activeMembers.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
                {l.owner_id && !activeMembers.some((m) => m.user_id === l.owner_id) && <option value={l.owner_id}>{l.owner_name}</option>}
              </Select>
            </label>
            <div className="flex items-end justify-between gap-2">
              <Toggle checked={l.is_hot} disabled={readOnly} onChange={(v) => patch({ is_hot: v }, v ? "Marked hot" : "No longer hot")} label={<span className="text-sm font-semibold">Hot</span>} />
              {can("leads.delete") && !readOnly && <Button size="icon-sm" variant="ghost" aria-label="Delete lead" onClick={() => setDel(true)}><Trash2 className="size-4" aria-hidden /></Button>}
            </div>
          </div>
        )}
      </header>

      {/* mobile: tabs; desktop: two columns */}
      {!desktop ? (
      <div>
        <Tabs className="mb-4" value={tab} onChange={setTab} items={[
          { value: "ledger", label: "Ledger" }, { value: "next", label: "Next" }, { value: "details", label: "Details" }, { value: "market", label: "Market" }, { value: "privacy", label: "Consent" },
        ]} />
        <div className="space-y-4">
          {tab === "ledger" && <LedgerPanel lead={l} />}
          {tab === "next" && <><TasksPanel lead={l} /><VisitsPanel lead={l} /></>}
          {tab === "details" && <>{details}{can("audit.view") && <ActivityPanel lead={l} />}</>}
          {tab === "market" && <><MatchingRivalsPanel lead={l} /><QuotesPanel lead={l} /></>}
          {tab === "privacy" && <ConsentPanel lead={l} />}
        </div>
      </div>
      ) : (
      <div className="grid gap-5 grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-5"><LedgerPanel lead={l} /><MatchingRivalsPanel lead={l} /><QuotesPanel lead={l} /></div>
        <div className="space-y-5"><TasksPanel lead={l} /><VisitsPanel lead={l} />{details}<ConsentPanel lead={l} />{can("audit.view") && <ActivityPanel lead={l} />}</div>
      </div>
      )}

      {/* mobile sticky action bar */}
      {!deleted && !desktop && (
        <div className={cn("fixed inset-x-0 bottom-16 z-20 border-t border-line bg-paper px-4 py-2 md:hidden")}>
          <ContactButtons lead={l} className="justify-between [&>*]:flex-1" />
        </div>
      )}
      {target && <StageChangeDialog lead={l} to={target} onClose={() => setStageTo(null)} onDone={refresh} />}
      <Confirm open={del} onOpenChange={setDel} destructive title={`Delete ${l.name}?`} description="The lead is hidden from lists and reports. Its ledger is kept." confirmLabel="Delete"
        onConfirm={async () => {
          const { error } = await supabaseBrowser().from("leads").update({ deleted_at: new Date().toISOString() }).eq("id", id);
          if (error) return void toast.error(errorMessage(error));
          toast.success("Lead deleted");
          setDel(false);
          refresh();
          router.push("/app/leads");
        }} />
    </div>
  );
}
