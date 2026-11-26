"use client";
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Lock } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge } from "@/components/ui/misc";
import { Confirm, Modal } from "@/components/ui/dialog";
import { useOrgData, useWorkspace } from "../workspace";
import { Section } from "./common";

const sb = () => supabaseBrowser();

function useRefresh() {
  const { orgId } = useWorkspace();
  const org = useOrgData();
  const qc = useQueryClient();
  return async () => { await org.refetch(); void qc.invalidateQueries({ queryKey: ["leads", orgId] }); void qc.invalidateQueries({ queryKey: ["today", orgId] }); };
}
async function run(p: PromiseLike<{ error: { message: string; code?: string } | null }>, ok: string) {
  const { error } = await p;
  if (error) { toast.error(errorMessage(error)); return false; }
  toast.success(ok);
  return true;
}

export function StagesSection() {
  const { stages } = useOrgData();
  const refresh = useRefresh();
  const [labels, setLabels] = React.useState<Record<string, string>>({});
  const open = stages.filter((s) => s.kind === "open");
  async function move(id: string, dir: -1 | 1) {
    const i = open.findIndex((s) => s.id === id);
    const j = i + dir;
    if (j < 0 || j >= open.length) return;
    const a = open[i], b = open[j];
    await sb().from("pipeline_stages").update({ position: b.position }).eq("id", a.id);
    await run(sb().from("pipeline_stages").update({ position: a.position }).eq("id", b.id), "Order updated");
    await refresh();
  }
  return (
    <Section title="Pipeline stages" description="Rename stages to match how your team talks. The seven stage types are fixed so reports stay comparable; open stages can be reordered.">
      <ul className="max-w-2xl space-y-2">
        {stages.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-[5px] border border-line p-2">
            <input type="color" aria-label={`Colour for ${s.label}`} className="size-9 cursor-pointer rounded border border-line" value={s.color}
              onChange={async (e) => { await sb().from("pipeline_stages").update({ color: e.target.value }).eq("id", s.id); await refresh(); }} />
            <Input aria-label={`Name for ${s.key} stage`} className="h-10 w-48" maxLength={40} value={labels[s.id] ?? s.label} onChange={(e) => setLabels({ ...labels, [s.id]: e.target.value })} />
            <Badge tone="muted"><Lock className="size-3" aria-hidden />{s.kind}</Badge>
            {(labels[s.id] ?? s.label) !== s.label && (
              <Button size="sm" onClick={async () => { if (await run(sb().from("pipeline_stages").update({ label: labels[s.id].trim() }).eq("id", s.id), "Stage renamed")) { setLabels({}); await refresh(); } }} disabled={!labels[s.id]?.trim()}>Save</Button>
            )}
            {s.kind === "open" && (
              <span className="ml-auto flex">
                <Button size="icon-sm" variant="ghost" aria-label={`Move ${s.label} up`} onClick={() => move(s.id, -1)}><ArrowUp className="size-4" aria-hidden /></Button>
                <Button size="icon-sm" variant="ghost" aria-label={`Move ${s.label} down`} onClick={() => move(s.id, 1)}><ArrowDown className="size-4" aria-hidden /></Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function LocationsSection() {
  const { orgId, ws } = useWorkspace();
  const { locations } = useOrgData();
  const refresh = useRefresh();
  const [name, setName] = React.useState("");
  const [bulk, setBulk] = React.useState("");
  const [rename, setRename] = React.useState<Record<string, string>>({});
  const [merge, setMerge] = React.useState<{ from: string; into: string } | null>(null);
  async function addMany(names: string[]) {
    const existing = new Set(locations.map((l) => l.name.toLowerCase()));
    const rows = [...new Set(names.map((n) => n.trim()).filter((n) => n && !existing.has(n.toLowerCase())))].map((n) => ({ org_id: orgId, name: n.slice(0, 80), city: ws.city }));
    if (!rows.length) return toast.message("Nothing new to add");
    if (await run(sb().from("locations").insert(rows), `Added ${rows.length} location${rows.length === 1 ? "" : "s"}`)) { setName(""); setBulk(""); await refresh(); }
  }
  return (
    <Section title="Locations (micro-markets / pockets)" description="Used for leads' preferred pockets, rival listings, price bands and closed deals.">
      <div className="flex max-w-xl gap-2">
        <Input aria-label="New location" placeholder="e.g. Gangapur Road" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void addMany([name]); }} />
        <Button onClick={() => addMany([name])} disabled={!name.trim()}>Add</Button>
      </div>
      <Field label="…or paste a list (one per line or comma-separated)" htmlFor="loc-bulk" className="mt-3 max-w-xl">
        <Textarea id="loc-bulk" rows={3} value={bulk} onChange={(e) => setBulk(e.target.value)} />
      </Field>
      {bulk.trim() && <Button className="mt-2" variant="outline" size="sm" onClick={() => addMany(bulk.split(/[\n,;]/))}>Add pasted locations</Button>}
      <ul className="mt-5 max-w-2xl divide-y divide-line-soft rounded-[6px] border border-line">
        {locations.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <Input aria-label={`Rename ${l.name}`} className="h-9 w-56" maxLength={80} value={rename[l.id] ?? l.name} onChange={(e) => setRename({ ...rename, [l.id]: e.target.value })} />
            {(rename[l.id] ?? l.name) !== l.name && <Button size="sm" onClick={async () => { if (await run(sb().from("locations").update({ name: rename[l.id].trim() }).eq("id", l.id), "Renamed")) { setRename({}); await refresh(); } }}>Save</Button>}
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setMerge({ from: l.id, into: "" })} disabled={locations.length < 2}>Merge into…</Button>
          </li>
        ))}
        {locations.length === 0 && <li className="px-3 py-4 text-sm text-mute">No locations yet.</li>}
      </ul>
      {merge && (
        <Confirm open onOpenChange={(o) => !o && setMerge(null)} title={`Merge “${locations.find((l) => l.id === merge.from)?.name}”`} confirmLabel="Merge"
          description="Every lead preference, rival listing, visit and closed deal moves to the chosen location. This can't be undone."
          onConfirm={async () => { if (!merge.into) return toast.error("Choose where to merge into"); if (await run(sb().rpc("merge_locations", { p_from: merge.from, p_into: merge.into }), "Locations merged")) { setMerge(null); await refresh(); } }}>
          <Select aria-label="Merge into" value={merge.into} onChange={(e) => setMerge({ ...merge, into: e.target.value })}>
            <option value="">Choose…</option>{locations.filter((l) => l.id !== merge.from).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
        </Confirm>
      )}
    </Section>
  );
}

export function SourcesSection() {
  const { orgId } = useWorkspace();
  const { sources } = useOrgData();
  const refresh = useRefresh();
  const [name, setName] = React.useState("");
  return (
    <Section title="Lead sources" description="Archived sources stay on old leads but can't be picked for new ones.">
      <div className="flex max-w-xl gap-2">
        <Input aria-label="New source" placeholder="e.g. NoBroker" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <Button disabled={!name.trim()} onClick={async () => { if (await run(sb().from("lead_sources").insert({ org_id: orgId, name: name.trim(), position: sources.length + 1 }), "Source added")) { setName(""); await refresh(); } }}>Add</Button>
      </div>
      <ul className="mt-4 max-w-xl divide-y divide-line-soft rounded-[6px] border border-line">
        {sources.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
            <span className={s.archived ? "text-mute line-through" : ""}>{s.name}</span>
            <Button size="sm" variant="ghost" onClick={async () => { if (await run(sb().from("lead_sources").update({ archived: !s.archived }).eq("id", s.id), s.archived ? "Restored" : "Archived")) await refresh(); }}>{s.archived ? "Restore" : "Archive"}</Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function ReasonsSection() {
  const { orgId } = useWorkspace();
  const { reasons } = useOrgData();
  const refresh = useRefresh();
  const [kind, setKind] = React.useState<"lost" | "win">("lost");
  const [label, setLabel] = React.useState("");
  return (
    <Section title="Win and loss reasons" description="Lost reasons are required when a lead is marked Lost and feed the ‘Where deals leak’ report.">
      <div className="flex max-w-xl gap-2">
        <Select aria-label="Reason type" className="w-32" value={kind} onChange={(e) => setKind(e.target.value as "lost" | "win")}><option value="lost">Lost</option><option value="win">Win</option></Select>
        <Input aria-label="New reason" maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} />
        <Button disabled={!label.trim()} onClick={async () => { if (await run(sb().from("reasons").insert({ org_id: orgId, kind, label: label.trim(), position: reasons.length + 1 }), "Reason added")) { setLabel(""); await refresh(); } }}>Add</Button>
      </div>
      {(["lost", "win"] as const).map((k) => (
        <div key={k} className="mt-4 max-w-xl">
          <h3 className="mb-2 text-sm font-semibold">{k === "lost" ? "Lost reasons" : "Win reasons"}</h3>
          <ul className="divide-y divide-line-soft rounded-[6px] border border-line">
            {reasons.filter((r) => r.kind === k).map((r) => (
              <li key={r.id} className="flex items-center justify-between px-3 py-2 text-sm">
                <span className={r.archived ? "text-mute line-through" : ""}>{r.label}</span>
                <Button size="sm" variant="ghost" onClick={async () => { if (await run(sb().from("reasons").update({ archived: !r.archived }).eq("id", r.id), r.archived ? "Restored" : "Archived")) await refresh(); }}>{r.archived ? "Restore" : "Archive"}</Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Section>
  );
}

export function TemplatesSection() {
  const { orgId } = useWorkspace();
  const { templates } = useOrgData();
  const refresh = useRefresh();
  const [edit, setEdit] = React.useState<{ id?: string; name: string; body: string } | null>(null);
  const [del, setDel] = React.useState<string | null>(null);
  return (
    <Section title="WhatsApp message templates" description="Editable snippets agents can pick before opening WhatsApp. Variables: {name}, {agent}, {brokerage}, {property}. Nothing is ever sent automatically."
      action={<Button size="sm" onClick={() => setEdit({ name: "", body: "" })}>New template</Button>}>
      <ul className="max-w-2xl space-y-2">
        {templates.map((t) => (
          <li key={t.id} className="rounded-[5px] border border-line p-3">
            <div className="flex items-center justify-between gap-2"><p className="font-semibold">{t.name}</p>
              <span><Button size="sm" variant="ghost" onClick={() => setEdit(t)}>Edit</Button><Button size="sm" variant="ghost" onClick={() => setDel(t.id)}>Delete</Button></span></div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-mute">{t.body}</p>
          </li>
        ))}
      </ul>
      {edit && (
        <Modal open onOpenChange={(o) => !o && setEdit(null)} title={edit.id ? "Edit template" : "New template"} footer={<><Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button>
          <Button disabled={!edit.name.trim() || !edit.body.trim()} onClick={async () => {
            const ok = edit.id ? await run(sb().from("message_templates").update({ name: edit.name.trim(), body: edit.body.trim() }).eq("id", edit.id), "Template saved")
              : await run(sb().from("message_templates").insert({ org_id: orgId, name: edit.name.trim(), body: edit.body.trim() }), "Template added");
            if (ok) { setEdit(null); await refresh(); }
          }}>Save</Button></>}>
          <div className="space-y-3">
            <Field label="Name" htmlFor="tp-name"><Input id="tp-name" maxLength={60} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Message" htmlFor="tp-body" hint={`${edit.body.length}/1000`}><Textarea id="tp-body" rows={5} maxLength={1000} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
      <Confirm open={!!del} onOpenChange={(o) => !o && setDel(null)} destructive title="Delete this template?" confirmLabel="Delete"
        onConfirm={async () => { if (await run(sb().from("message_templates").delete().eq("id", del!), "Deleted")) { setDel(null); await refresh(); } }} />
    </Section>
  );
}
