"use client";
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Modal, Confirm } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { MoneyInput } from "@/components/ui/inputs";
import { BHK, PROPERTY_TYPES, SOURCE_TYPES } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { median } from "@/lib/stats";
import { todayYmd } from "@/lib/time";
import { rivalSchema } from "@/lib/validators";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/utils";
import { useOrgData, useWorkspace } from "../workspace";

export type Agency = { id: string; name: string; city: string | null; notes: string | null; watched: boolean };
export type RivalRow = {
  id: string; agency_id: string; property_type: string; bhk: string | null; area_sqft: number | null; location_id: string; price: number; currency: string;
  observed_at: string; source_type: string; source_note: string | null; status: string; verified_at: string | null; verified_by: string | null;
  created_by: string | null; created_at: string; updated_at: string; agencies: { name: string } | null; locations: { name: string } | null;
};

export function portalManualAvailable(ws: ReturnType<typeof useWorkspace>["ws"]) {
  return ws.country === "IN" && !!ws.features?.portal_manual_allowed && !!ws.settings?.portal_manual_enabled && !!ws.settings?.portal_manual_accepted_at;
}

export function RivalFormModal({ agencies, edit, onClose, onSaved }: { agencies: Agency[]; edit?: RivalRow | null; onClose: () => void; onSaved: () => void }) {
  const { ws, orgId } = useWorkspace();
  const org = useOrgData();
  const qc = useQueryClient();
  const sb = supabaseBrowser();
  const tz = ws.timezone;
  const [v, setV] = React.useState({
    agency_id: edit?.agency_id ?? "", property_type: edit?.property_type ?? "apartment", bhk: edit?.bhk ?? "", area_sqft: edit?.area_sqft ?? null as number | null,
    location_id: edit?.location_id ?? "", price: edit?.price ?? null as number | null, observed_at: edit?.observed_at ?? todayYmd(tz),
    source_type: edit?.source_type ?? "own_observation", source_note: edit?.source_note ?? "", status: (edit?.status ?? "active") as "active" | "sold" | "withdrawn",
  });
  const [newAgency, setNewAgency] = React.useState("");
  const [newLoc, setNewLoc] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [outlier, setOutlier] = React.useState<string | null>(null);
  const portal = portalManualAvailable(ws);
  const sources = SOURCE_TYPES.filter((s) => s.value !== "portal_manual" || portal || edit?.source_type === "portal_manual");
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((s) => ({ ...s, [k]: val }));

  async function ensureRefs() {
    let agency_id = v.agency_id;
    let location_id = v.location_id;
    if (agency_id === "__new") {
      if (newAgency.trim().length < 2) throw Object.assign(new Error("Enter the agency name"), { field: "agency_id" });
      const { data, error } = await sb.from("agencies").insert({ org_id: orgId, name: newAgency.trim(), city: ws.city }).select("id").single();
      if (error) throw error;
      agency_id = data.id;
    }
    if (location_id === "__new") {
      if (!newLoc.trim()) throw Object.assign(new Error("Enter the pocket name"), { field: "location_id" });
      const { data, error } = await sb.from("locations").insert({ org_id: orgId, name: newLoc.trim(), city: ws.city }).select("id").single();
      if (error) throw error;
      location_id = data.id;
      void org.refetch();
    }
    return { agency_id, location_id };
  }

  async function checkOutlier(): Promise<string | null> {
    if (!v.price || !v.location_id || v.location_id === "__new") return null;
    const since = new Date(Date.now() - 60 * 86400e3).toISOString().slice(0, 10);
    const { data } = await sb.from("rival_listings").select("price").eq("org_id", orgId).eq("location_id", v.location_id).eq("property_type", v.property_type).is("deleted_at", null).gte("observed_at", since).limit(200);
    const prices = ((data ?? []) as Array<{ price: number }>).map((r) => Number(r.price));
    if (prices.length < 3) return null;
    const med = median(prices)!;
    if (v.price > med * 3 || v.price < med / 3) return `This is far from the typical asking price in this pocket (median ${formatMoney(med, ws.currency)}). Save anyway?`;
    return null;
  }

  async function save(skipOutlier = false) {
    const parsed = rivalSchema.safeParse({ ...v, agency_id: v.agency_id === "__new" ? (newAgency ? "new" : "") : v.agency_id, location_id: v.location_id === "__new" ? (newLoc ? "new" : "") : v.location_id, price: v.price ?? undefined });
    const fe: Record<string, string> = {};
    if (!parsed.success) for (const i of parsed.error.issues) fe[String(i.path[0])] = i.message;
    if (v.observed_at > todayYmd(tz)) fe.observed_at = "Date seen can't be in the future";
    if (v.price && ws.currency === "INR" && (v.price < 1_00_000_00 || v.price > 500_00_00_000_00)) fe.price = "Price must be between ₹1 L and ₹500 Cr";
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setBusy(true);
    try {
      if (!skipOutlier) {
        const msg = await checkOutlier();
        if (msg) { setOutlier(msg); setBusy(false); return; }
      }
      const refs = await ensureRefs();
      const row = { ...refs, property_type: v.property_type, bhk: v.bhk || null, area_sqft: v.area_sqft || null, price: v.price, currency: ws.currency,
        observed_at: v.observed_at, source_type: v.source_type, source_note: v.source_note.trim() || null, status: v.status };
      const res = edit ? await sb.from("rival_listings").update(row).eq("id", edit.id) : await sb.from("rival_listings").insert({ ...row, org_id: orgId });
      if (res.error) throw res.error;
      toast.success(edit ? "Listing updated" : "Rival listing added");
      void qc.invalidateQueries({ queryKey: ["rivals", orgId] });
      void qc.invalidateQueries({ queryKey: ["today", orgId] });
      onSaved();
      onClose();
    } catch (e) {
      const field = (e as { field?: string }).field;
      if (field) setErrors({ [field]: (e as Error).message }); else toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} size="lg" title={edit ? "Edit rival listing" : "Add rival listing"}
      description="Business facts only: agency, type, pocket, price and when you saw it. Never record seller names, phone numbers, listing text, photos or links."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={() => save()} data-testid="rival-save">{edit ? "Save" : "Add listing"}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Agency" htmlFor="rv-agency" required error={errors.agency_id}>
          <Select id="rv-agency" value={v.agency_id} onChange={(e) => set("agency_id", e.target.value)} aria-invalid={!!errors.agency_id}>
            <option value="">Choose…</option>
            {agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            <option value="__new">+ New agency…</option>
          </Select>
          {v.agency_id === "__new" && <Input className="mt-2" aria-label="New agency name" placeholder="Agency name" maxLength={100} value={newAgency} onChange={(e) => setNewAgency(e.target.value)} />}
        </Field>
        <Field label="Pocket (micro-location)" htmlFor="rv-loc" required error={errors.location_id}>
          <Select id="rv-loc" value={v.location_id} onChange={(e) => set("location_id", e.target.value)} aria-invalid={!!errors.location_id}>
            <option value="">Choose…</option>
            {org.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            <option value="__new">+ New pocket…</option>
          </Select>
          {v.location_id === "__new" && <Input className="mt-2" aria-label="New pocket name" placeholder="e.g. Gangapur Road" maxLength={80} value={newLoc} onChange={(e) => setNewLoc(e.target.value)} />}
        </Field>
        <Field label="Property type" htmlFor="rv-type" required error={errors.property_type}>
          <Select id="rv-type" value={v.property_type} onChange={(e) => set("property_type", e.target.value)}>{PROPERTY_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>
        </Field>
        <Field label="BHK" htmlFor="rv-bhk">
          <Select id="rv-bhk" value={v.bhk} onChange={(e) => set("bhk", e.target.value)}><option value="">—</option>{BHK.map((b) => <option key={b} value={b}>{b} BHK</option>)}</Select>
        </Field>
        <Field label="Asking price" htmlFor="rv-price" required error={errors.price}>
          <MoneyInput id="rv-price" value={v.price} currency={ws.currency} onChange={(p) => set("price", p)} required />
        </Field>
        <Field label="Area (sq ft)" htmlFor="rv-area" error={errors.area_sqft}>
          <Input id="rv-area" inputMode="numeric" value={v.area_sqft ?? ""} onChange={(e) => set("area_sqft", e.target.value ? Math.round(Number(e.target.value.replace(/[^0-9]/g, ""))) || null : null)} />
        </Field>
        <Field label="Date seen" htmlFor="rv-date" required error={errors.observed_at}>
          <Input id="rv-date" type="date" max={todayYmd(tz)} value={v.observed_at} onChange={(e) => set("observed_at", e.target.value)} />
        </Field>
        <Field label="Status" htmlFor="rv-status">
          <Select id="rv-status" value={v.status} onChange={(e) => set("status", e.target.value as typeof v.status)}>
            <option value="active">Active</option><option value="sold">Sold</option><option value="withdrawn">Withdrawn</option>
          </Select>
        </Field>
        <Field label="Where did this come from?" htmlFor="rv-src" required error={errors.source_type} className="sm:col-span-2" hint={SOURCE_TYPES.find((s) => s.value === v.source_type)?.hint}>
          <Select id="rv-src" value={v.source_type} onChange={(e) => set("source_type", e.target.value)}>{sources.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
        </Field>
        <Field label="Source note (optional)" htmlFor="rv-note" error={errors.source_note} hint={`${v.source_note.length}/200 · e.g. "Hoarding on Gangapur Road", "Buyer shared their quote"`} className="sm:col-span-2">
          <Textarea id="rv-note" rows={2} maxLength={200} value={v.source_note} onChange={(e) => set("source_note", e.target.value)} />
        </Field>
      </div>
      <Confirm open={!!outlier} onOpenChange={(o) => !o && setOutlier(null)} title="Unusual price" description={outlier ?? ""} confirmLabel="Save anyway"
        onConfirm={async () => { setOutlier(null); await save(true); }} />
    </Modal>
  );
}
