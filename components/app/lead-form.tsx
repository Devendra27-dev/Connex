"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea, Toggle } from "@/components/ui/form";
import { MoneyInput, PhoneInput } from "@/components/ui/inputs";
import { Badge } from "@/components/ui/misc";
import { leadFormSchema, type LeadFormValues } from "@/lib/validators";
import { normalisePhone } from "@/lib/phone";
import { BHK, PROPERTY_TYPES, PURPOSES, TIMELINES } from "@/lib/labels";
import { formatRelative } from "@/lib/time";
import { supabaseBrowser } from "@/lib/supabase/client";
import { enqueue, isNetworkError } from "@/lib/offline-queue";
import { errorMessage, uuid, cn } from "@/lib/utils";
import { useOrgData, useWorkspace } from "./workspace";

export type EditableLead = {
  id: string;
  name: string;
  phone_e164: string;
  alt_phone_e164: string | null;
  email: string | null;
  source_id: string | null;
  owner_id: string | null;
  stage_id: string;
  is_hot: boolean;
  purpose: string | null;
  property_type: string | null;
  bhk: string | null;
  budget_min: number | null;
  budget_max: number | null;
  preferred_location_ids: string[];
  timeline: string | null;
  notes: string | null;
  tags: string[];
  updated_at: string;
};

type Dup = {
  id: string;
  name: string;
  owner_name: string | null;
  stage_label: string;
  last_contacted_at: string | null;
  can_open: boolean;
  can_merge: boolean;
  can_create_anyway: boolean;
};

const Ctx = React.createContext<{ openCreate: (prefill?: Partial<LeadFormValues>) => void; openEdit: (lead: EditableLead) => void } | null>(null);
export function useLeadForm() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error("useLeadForm outside LeadFormProvider");
  return c;
}

export function LeadFormProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<{ mode: "create" | "edit"; lead?: EditableLead; prefill?: Partial<LeadFormValues>; key: number } | null>(null);
  const value = React.useMemo(
    () => ({
      openCreate: (prefill?: Partial<LeadFormValues>) => setState({ mode: "create", prefill, key: Date.now() }),
      openEdit: (lead: EditableLead) => setState({ mode: "edit", lead, key: Date.now() }),
    }),
    [],
  );
  return (
    <Ctx.Provider value={value}>
      {children}
      {state && <LeadFormModal key={state.key} mode={state.mode} lead={state.lead} prefill={state.prefill} onClose={() => setState(null)} />}
    </Ctx.Provider>
  );
}

function LeadFormModal({ mode, lead, prefill, onClose }: { mode: "create" | "edit"; lead?: EditableLead; prefill?: Partial<LeadFormValues>; onClose: () => void }) {
  const { me, ws, orgId, can, readOnly } = useWorkspace();
  const { sources, stages, activeMembers, locations, stageByKey } = useOrgData();
  const qc = useQueryClient();
  const router = useRouter();
  const sb = supabaseBrowser();
  const [open, setOpen] = React.useState(true);
  const [more, setMore] = React.useState(mode === "edit");
  const [dup, setDup] = React.useState<Dup | null>(null);
  const [dupChoice, setDupChoice] = React.useState<"anyway" | null>(null);
  const [busy, setBusy] = React.useState<null | "save" | "merge">(null);
  const [tagText, setTagText] = React.useState("");
  const [serverError, setServerError] = React.useState<string | null>(null);
  const canAssign = can("leads.assign");
  const defaultStage = stageByKey("new")?.id ?? stages[0]?.id ?? "";

  const form = useForm<LeadFormValues>({
    resolver: zodResolver(leadFormSchema),
    mode: "onTouched",
    defaultValues: lead
      ? {
          name: lead.name, phone: lead.phone_e164, phone_country: "IN", alt_phone: lead.alt_phone_e164 ?? "", email: lead.email ?? "",
          source_id: lead.source_id ?? "", owner_id: lead.owner_id ?? "", stage_id: lead.stage_id, is_hot: lead.is_hot,
          purpose: lead.purpose ?? "", property_type: lead.property_type ?? "", bhk: lead.bhk ?? "",
          budget_min: lead.budget_min, budget_max: lead.budget_max, preferred_location_ids: lead.preferred_location_ids,
          timeline: lead.timeline ?? "", notes: lead.notes ?? "", tags: lead.tags, consent: false, consent_channel: "call",
        }
      : {
          name: "", phone: "", phone_country: "IN", alt_phone: "", email: "", source_id: "", owner_id: me.user_id, stage_id: defaultStage,
          is_hot: false, purpose: "", property_type: "", bhk: "", budget_min: null, budget_max: null, preferred_location_ids: [],
          timeline: "", notes: "", tags: [], consent: false, consent_channel: "call", ...prefill,
        },
  });
  const { register, control, handleSubmit, formState, watch, setValue, getValues } = form;
  const errors = formState.errors;

  React.useEffect(() => {
    if (!getValues("stage_id") && defaultStage) setValue("stage_id", defaultStage);
  }, [defaultStage, getValues, setValue]);

  function close() {
    setOpen(false);
    setTimeout(onClose, 150);
  }

  async function checkDuplicate(e164: string | null) {
    if (!e164 || (lead && e164 === lead.phone_e164)) return setDup(null);
    const { data } = await sb.rpc("find_duplicate", { p_org: orgId, p_phone: e164, p_exclude: lead?.id ?? null });
    setDup((data as Dup) ?? null);
    setDupChoice(null);
  }

  function toRow(v: LeadFormValues) {
    const phone = normalisePhone(v.phone, (v.phone_country ?? "IN") as never);
    const alt = v.alt_phone ? normalisePhone(v.alt_phone, (v.phone_country ?? "IN") as never) : null;
    return {
      name: v.name.trim(),
      phone_e164: phone.ok ? phone.e164 : v.phone,
      alt_phone_e164: alt && alt.ok ? alt.e164 : null,
      email: v.email ? v.email.trim().toLowerCase() : null,
      source_id: v.source_id || null,
      owner_id: canAssign ? v.owner_id || null : lead ? lead.owner_id : me.user_id,
      is_hot: !!v.is_hot,
      purpose: v.purpose || null,
      property_type: v.property_type || null,
      bhk: v.bhk || null,
      budget_min: v.budget_min ?? null,
      budget_max: v.budget_max ?? null,
      preferred_location_ids: v.preferred_location_ids ?? [],
      timeline: v.timeline || null,
      notes: v.notes?.trim() || null,
      tags: v.tags ?? [],
    };
  }

  function refresh() {
    void qc.invalidateQueries({ queryKey: ["leads", orgId] });
    void qc.invalidateQueries({ queryKey: ["today", orgId] });
    void qc.invalidateQueries({ queryKey: ["dashboard", orgId] });
    if (lead) void qc.invalidateQueries({ queryKey: ["lead", lead.id] });
  }

  async function onSubmit(v: LeadFormValues) {
    setServerError(null);
    if (readOnly) return setServerError("This workspace is read-only.");
    if (dup && mode === "create" && dupChoice !== "anyway") return setServerError("This phone number already belongs to a lead — choose what to do above.");
    setBusy("save");
    const row = toRow(v);
    try {
      if (mode === "edit" && lead) {
        const { data, error } = await sb.from("leads").update(row).eq("id", lead.id).eq("updated_at", lead.updated_at).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("This lead changed since you opened it — close and reload to see the latest.");
        toast.success("Lead updated");
        refresh();
        close();
        return;
      }
      const id = uuid();
      const insert = { id, org_id: orgId, stage_id: v.stage_id || defaultStage, currency: ws.currency, duplicate_of: dupChoice === "anyway" && dup ? dup.id : null, ...row };
      const { error } = await sb.from("leads").insert(insert);
      if (error) throw Object.assign(error, { __insert: insert });
      if (v.consent) {
        const { error: cErr } = await sb.from("consents").insert({ org_id: orgId, lead_id: id, channel: v.consent_channel, text_version: ws.settings.consent_text_version ?? 1, evidence: "Recorded by agent", recorded_by: me.user_id });
        if (cErr) toast.error(`Lead saved, but consent wasn't recorded: ${errorMessage(cErr)}`);
      }
      toast.success("Lead added", { action: { label: "Open", onClick: () => router.push(`/app/leads/${id}`) } });
      refresh();
      close();
    } catch (e) {
      const insert = (e as { __insert?: Record<string, unknown> }).__insert;
      if (mode === "create" && insert && isNetworkError(e)) {
        await enqueue({ id: insert.id as string, kind: "quick_lead", payload: insert });
        toast.message("Saved offline", { description: "The lead will be added when you're back online." });
        close();
      } else {
        const msg = errorMessage(e);
        setServerError(msg);
        if (/already exists/.test(msg)) void checkDuplicate(row.phone_e164);
      }
    } finally {
      setBusy(null);
    }
  }

  async function mergeIntoExisting() {
    if (!dup) return;
    const ok = await form.trigger();
    if (!ok) return;
    setBusy("merge");
    try {
      const v = getValues();
      const id = uuid();
      const { error } = await sb.from("leads").insert({ id, org_id: orgId, stage_id: defaultStage, currency: ws.currency, duplicate_of: dup.id, ...toRow(v) });
      if (error) throw error;
      const { error: mErr } = await sb.rpc("merge_leads", { p_target: dup.id, p_source: id });
      if (mErr) throw mErr;
      toast.success(`Merged into ${dup.name}`);
      refresh();
      close();
      router.push(`/app/leads/${dup.id}`);
    } catch (e) {
      setServerError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const locIds = watch("preferred_location_ids") ?? [];
  const tags = watch("tags") ?? [];

  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && close()}
      size="lg"
      title={mode === "edit" ? `Edit ${lead?.name}` : "Add lead"}
      description={mode === "create" ? "Name, phone and source are enough — add details later." : undefined}
      footer={
        <>
          <Button variant="outline" onClick={close}>Cancel</Button>
          <Button onClick={handleSubmit(onSubmit)} loading={busy === "save"} disabled={!!busy || readOnly} data-testid="lead-save">
            {mode === "edit" ? "Save changes" : "Add lead"}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="lf-name" required error={errors.name?.message}>
            <Input id="lf-name" autoComplete="off" autoFocus={mode === "create"} aria-invalid={!!errors.name} {...register("name")} />
          </Field>
          <Field label="Phone" htmlFor="lf-phone" required error={errors.phone?.message}>
            <Controller
              control={control}
              name="phone"
              render={({ field }) => (
                <PhoneInput
                  id="lf-phone"
                  value={field.value}
                  required
                  error={errors.phone?.message}
                  onChange={(raw) => field.onChange(raw)}
                  onBlurNormalised={(e164) => {
                    field.onBlur();
                    void checkDuplicate(e164);
                  }}
                />
              )}
            />
          </Field>
        </div>

        {dup && (
          <div role="alert" className="rounded-[6px] border border-red/40 bg-[#fff6f5] p-4" data-testid="duplicate-card">
            <p className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="size-4 text-red" aria-hidden />This number already belongs to a lead</p>
            <p className="mt-2 text-sm"><strong>{dup.name}</strong> · {dup.stage_label} · owner {dup.owner_name ?? "unassigned"} · last contact {formatRelative(dup.last_contacted_at)}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {dup.can_open && <Button asChild size="sm" variant="outline"><Link href={`/app/leads/${dup.id}`} onClick={close}>Open existing</Link></Button>}
              {mode === "create" && dup.can_merge && <Button size="sm" variant="outline" loading={busy === "merge"} onClick={mergeIntoExisting}>Merge into existing</Button>}
              {mode === "create" && dup.can_create_anyway && (
                <Button size="sm" variant={dupChoice === "anyway" ? "primary" : "outline"} onClick={() => setDupChoice("anyway")}>Create anyway</Button>
              )}
            </div>
            {!dup.can_merge && <p className="mt-2 text-xs text-mute">Ask a manager if this lead should be merged or reassigned.</p>}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Source" htmlFor="lf-source" required error={errors.source_id?.message}>
            <Select id="lf-source" aria-invalid={!!errors.source_id} {...register("source_id")}>
              <option value="">Choose…</option>
              {sources.filter((s) => !s.archived || s.id === lead?.source_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          {canAssign && (
            <Field label="Owner" htmlFor="lf-owner">
              <Select id="lf-owner" {...register("owner_id")}>
                <option value="">Unassigned</option>
                {activeMembers.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}{m.user_id === me.user_id ? " (me)" : ""}</option>)}
              </Select>
            </Field>
          )}
        </div>

        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline">
          <ChevronDown className={cn("size-4 transition-transform", more && "rotate-180")} aria-hidden /> {more ? "Fewer details" : "More details"}
        </button>

        {more && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Alternate phone" htmlFor="lf-alt" error={errors.alt_phone?.message}>
                <Input id="lf-alt" type="tel" inputMode="tel" {...register("alt_phone")} />
              </Field>
              <Field label="Email" htmlFor="lf-email" error={errors.email?.message}>
                <Input id="lf-email" type="email" autoComplete="off" {...register("email")} />
              </Field>
              {mode === "create" && (
                <Field label="Stage" htmlFor="lf-stage">
                  <Select id="lf-stage" {...register("stage_id")}>
                    {stages.filter((s) => s.kind === "open" || s.kind === "dormant").map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </Select>
                </Field>
              )}
              <Field label="Purpose" htmlFor="lf-purpose">
                <Select id="lf-purpose" {...register("purpose")}>
                  <option value="">—</option>
                  {PURPOSES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </Select>
              </Field>
              <Field label="Property type" htmlFor="lf-type">
                <Select id="lf-type" {...register("property_type")}>
                  <option value="">—</option>
                  {PROPERTY_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </Select>
              </Field>
              <Field label="BHK" htmlFor="lf-bhk">
                <Select id="lf-bhk" {...register("bhk")}>
                  <option value="">—</option>
                  {BHK.map((b) => <option key={b} value={b}>{b} BHK</option>)}
                </Select>
              </Field>
              <Field label="Budget min" htmlFor="lf-bmin">
                <Controller control={control} name="budget_min" render={({ field }) => <MoneyInput id="lf-bmin" value={field.value ?? null} currency={ws.currency} onChange={field.onChange} />} />
              </Field>
              <Field label="Budget max" htmlFor="lf-bmax" error={errors.budget_max?.message}>
                <Controller control={control} name="budget_max" render={({ field }) => <MoneyInput id="lf-bmax" value={field.value ?? null} currency={ws.currency} onChange={field.onChange} />} />
              </Field>
              <Field label="Timeline" htmlFor="lf-timeline">
                <Select id="lf-timeline" {...register("timeline")}>
                  <option value="">—</option>
                  {TIMELINES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </Select>
              </Field>
            </div>
            <fieldset>
              <legend className="mb-1.5 text-[13px] font-semibold">Preferred locations</legend>
              {locations.length === 0 ? (
                <p className="text-sm text-mute">No locations yet — add them in Settings → Locations.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {locations.map((l) => {
                    const on = locIds.includes(l.id);
                    return (
                      <button key={l.id} type="button" aria-pressed={on}
                        onClick={() => setValue("preferred_location_ids", on ? locIds.filter((x) => x !== l.id) : [...locIds, l.id], { shouldDirty: true })}
                        className={cn("h-9 rounded-[5px] border px-3 text-sm", on ? "border-ink bg-ink text-paper" : "border-line hover:bg-wash")}>
                        {l.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>
            <Field label="Notes" htmlFor="lf-notes" error={errors.notes?.message}>
              <Textarea id="lf-notes" maxLength={5000} {...register("notes")} />
            </Field>
            <Field label="Tags" htmlFor="lf-tags" hint="Press Enter to add">
              <div className="flex flex-wrap items-center gap-2">
                {tags.map((t) => (
                  <Badge key={t} tone="outline">
                    {t}
                    <button type="button" aria-label={`Remove tag ${t}`} onClick={() => setValue("tags", tags.filter((x) => x !== t))} className="ml-1">×</button>
                  </Badge>
                ))}
                <Input id="lf-tags" className="h-9 w-40" value={tagText} maxLength={30} onChange={(e) => setTagText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && tagText.trim()) {
                      e.preventDefault();
                      if (!tags.includes(tagText.trim())) setValue("tags", [...tags, tagText.trim()]);
                      setTagText("");
                    }
                  }} />
              </div>
            </Field>
            <Controller control={control} name="is_hot" render={({ field }) => <Toggle checked={!!field.value} onChange={field.onChange} label="Hot lead" />} />
            {mode === "create" && (
              <div className="rounded-[5px] border border-line p-3">
                <Controller control={control} name="consent" render={({ field }) => (
                  <Checkbox checked={!!field.value} onChange={(e) => field.onChange(e.target.checked)} label="Lead agreed to be contacted" />
                )} />
                {watch("consent") && (
                  <Field label="How did they agree?" htmlFor="lf-cchan" className="mt-2">
                    <Select id="lf-cchan" {...register("consent_channel")}>
                      <option value="call">On a call</option>
                      <option value="whatsapp">On WhatsApp</option>
                      <option value="in_person">In person</option>
                      <option value="email">By email</option>
                      <option value="other">Other</option>
                    </Select>
                  </Field>
                )}
              </div>
            )}
          </div>
        )}
        {serverError && <p role="alert" className="text-sm font-medium text-red">{serverError}</p>}
        <button type="submit" className="sr-only" tabIndex={-1}>Submit</button>
      </form>
    </Modal>
  );
}
