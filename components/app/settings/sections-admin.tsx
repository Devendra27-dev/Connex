"use client";
import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, KeyRound, RefreshCw, Trash2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { copyText, downloadFile, errorMessage, generateTempPassword, toCsv } from "@/lib/utils";
import { formatDateTime, formatRelative } from "@/lib/time";
import { ROLES } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { Badge, SkeletonRows } from "@/components/ui/misc";
import { Confirm, Modal } from "@/components/ui/dialog";
import { useOrgData, useWorkspace } from "../workspace";
import { Section, whatsappCredentialsMessage } from "./common";

const sb = () => supabaseBrowser();

export function CredentialsCard({ name, email, password, org, title = "Login details" }: { name: string; email: string; password: string; org: string; title?: string }) {
  const msg = whatsappCredentialsMessage(name, email, password, org);
  return (
    <div className="rounded-[6px] border-2 border-ink p-4" data-testid="credentials">
      <p className="font-semibold">{title}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-mute">Email</dt><dd className="break-all font-medium">{email}</dd>
        <dt className="text-mute">Temporary password</dt><dd className="font-mono font-semibold" data-testid="temp-password">{password}</dd>
      </dl>
      <p className="mt-2 text-xs text-mute">Shown once. They&apos;ll be asked to choose their own password at first sign-in.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={async () => { if (await copyText(msg)) toast.success("WhatsApp message copied"); }}><Copy className="size-4" aria-hidden />Copy WhatsApp message</Button>
        <Button size="sm" variant="outline" onClick={async () => { if (await copyText(password)) toast.success("Password copied"); }}>Copy password</Button>
      </div>
    </div>
  );
}

export function TeamSection() {
  const { orgId, ws, me } = useWorkspace();
  const { members, refetch } = useOrgData();
  const qc = useQueryClient();
  const [invite, setInvite] = React.useState(false);
  const [form, setForm] = React.useState({ name: "", email: "", role: "agent" });
  const [creds, setCreds] = React.useState<{ name: string; email: string; password: string; title: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [reset, setReset] = React.useState<{ user_id: string; name: string; email: string } | null>(null);
  const active = members.filter((m) => m.status === "active").length;
  const full = ws.seat_limit !== null && active >= ws.seat_limit;
  const refresh = async () => { await refetch(); void qc.invalidateQueries({ queryKey: ["org-data", orgId] }); };

  async function update(userId: string, patch: Record<string, unknown>, ok: string) {
    const { data, error } = await sb().from("memberships").update(patch).eq("org_id", orgId).eq("user_id", userId).select("id");
    if (error) return toast.error(error.message.includes("Seat limit") ? "Seat limit reached — contact Connex" : errorMessage(error));
    if (!data?.length) return toast.error("Not allowed");
    toast.success(ok);
    await refresh();
  }

  return (
    <Section title="Team" description={<>Seats: <strong>{active}</strong>{ws.seat_limit ? ` of ${ws.seat_limit}` : ""} active. {full && <span className="font-semibold text-red">Seat limit reached — contact Connex for more seats.</span>}</>}
      action={<Button size="sm" onClick={() => { setInvite(true); setErr(null); }} disabled={full} data-testid="invite-member">Add member</Button>}>
      <ul className="divide-y divide-line-soft rounded-[6px] border border-line">
        {members.map((m) => (
          <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{m.name}{m.user_id === me.user_id && <span className="ml-1 text-xs text-mute">(you)</span>}</p>
              <p className="truncate text-xs text-mute">{m.email}</p>
            </div>
            {m.status !== "active" && <Badge tone="muted">Deactivated</Badge>}
            <Select aria-label={`Role for ${m.name}`} className="h-9 w-32 text-sm" value={m.role} disabled={m.user_id === me.user_id}
              onChange={(e) => update(m.user_id, { role: e.target.value }, "Role updated")}>
              {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </Select>
            {m.user_id !== me.user_id && (
              <>
                <Button size="sm" variant="ghost" onClick={() => setReset({ user_id: m.user_id, name: m.name, email: m.email })}><KeyRound className="size-4" aria-hidden />Reset password</Button>
                {m.status === "active"
                  ? <Button size="sm" variant="ghost" onClick={() => update(m.user_id, { status: "deactivated" }, `${m.name} deactivated`)}>Deactivate</Button>
                  : <Button size="sm" variant="ghost" onClick={() => update(m.user_id, { status: "active" }, `${m.name} reactivated`)}>Reactivate</Button>}
              </>
            )}
          </li>
        ))}
      </ul>
      {creds && <div className="mt-4"><CredentialsCard {...creds} org={ws.name} /></div>}
      {invite && (
        <Modal open onOpenChange={(o) => !o && setInvite(false)} size="sm" title="Add a team member" description="We create their login with a temporary password you can send on WhatsApp. No email is sent."
          footer={<><Button variant="outline" onClick={() => setInvite(false)}>Cancel</Button><Button loading={busy} data-testid="invite-submit" onClick={async () => {
            setErr(null);
            if (form.name.trim().length < 2) return setErr("Enter their name");
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) return setErr("Enter a valid email");
            setBusy(true);
            const password = generateTempPassword();
            const { data, error } = await sb().rpc("create_member", { p_org: orgId, p_email: form.email.trim().toLowerCase(), p_name: form.name.trim(), p_role: form.role, p_temp_password: password });
            setBusy(false);
            if (error) return setErr(error.message.includes("Seat limit") ? "Seat limit reached — contact Connex" : errorMessage(error));
            const existing = (data as { existing_user: boolean }).existing_user;
            setInvite(false);
            if (existing) toast.success(`${form.name} already has a Connex login and was added to this workspace`);
            else setCreds({ name: form.name.trim(), email: form.email.trim().toLowerCase(), password, title: `Login for ${form.name.trim()}` });
            setForm({ name: "", email: "", role: "agent" });
            await refresh();
          }}>Create login</Button></>}>
          <div className="space-y-3">
            <Field label="Name" htmlFor="tm-name" required><Input id="tm-name" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Email" htmlFor="tm-email" required><Input id="tm-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Role" htmlFor="tm-role"><Select id="tm-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select></Field>
            <p className="text-xs text-mute">Agents see only their own leads. Managers see the whole team, reassign, import and see team reports. Owners also manage settings, team and data.</p>
            {err && <p role="alert" className="text-sm font-medium text-red">{err}</p>}
          </div>
        </Modal>
      )}
      <Confirm open={!!reset} onOpenChange={(o) => !o && setReset(null)} title={`Reset ${reset?.name}'s password?`} confirmLabel="Reset password"
        description="Their current password stops working. You'll get a temporary one to send them; they must change it at next sign-in."
        onConfirm={async () => {
          if (!reset) return;
          const password = generateTempPassword();
          const { error } = await sb().rpc("reset_member_password", { p_org: orgId, p_user: reset.user_id, p_temp_password: password });
          if (error) return toast.error(errorMessage(error));
          setCreds({ name: reset.name, email: reset.email, password, title: `New temporary password for ${reset.name}` });
          setReset(null);
        }} />
    </Section>
  );
}

export function IntegrationsSection() {
  const { orgId, can, readOnly } = useWorkspace();
  const qc = useQueryClient();
  const owner = can("api.manage");
  const token = useQuery({ queryKey: ["form-token", orgId], queryFn: async () => (await sb().rpc("form_token", { p_org: orgId })).data as string | null });
  const keys = useQuery({ queryKey: ["api-keys", orgId], enabled: owner, queryFn: async () => (await sb().from("api_keys").select("id,name,prefix,last_used_at,revoked_at,created_at").eq("org_id", orgId).order("created_at", { ascending: false })).data ?? [] });
  const hooks = useQuery({ queryKey: ["webhooks", orgId], enabled: owner, queryFn: async () => (await sb().from("webhooks").select("id,url,events,secret,active,created_at").eq("org_id", orgId).order("created_at")).data ?? [] });
  const deliveries = useQuery({ queryKey: ["deliveries", orgId], enabled: owner, refetchInterval: 30_000, queryFn: async () => (await sb().from("webhook_deliveries").select("id,event,status,attempts,response_code,last_error,created_at").eq("org_id", orgId).order("created_at", { ascending: false }).limit(20)).data ?? [] });
  const [newKey, setNewKey] = React.useState<string | null>(null);
  const [keyName, setKeyName] = React.useState("");
  const [hookUrl, setHookUrl] = React.useState("");
  const [rotate, setRotate] = React.useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const formUrl = token.data ? `${origin}/f/${token.data}` : "";
  const snippet = `<iframe src="${formUrl}?embed=1" style="width:100%;max-width:520px;height:640px;border:0" title="Enquiry form" loading="lazy"></iframe>`;
  return (
    <div className="space-y-5">
      <Section title="Public lead form" description="Share the link or embed it on your website. Every submission becomes a lead (source: Website form) with a consent record, and owners/managers are notified.">
        {formUrl ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2"><code className="break-all rounded bg-wash px-2 py-1 text-xs">{formUrl}</code>
              <Button size="sm" variant="outline" onClick={async () => { if (await copyText(formUrl)) toast.success("Link copied"); }}><Copy className="size-4" aria-hidden />Copy link</Button>
              <Button asChild size="sm" variant="ghost"><a href={formUrl} target="_blank" rel="noopener">Open</a></Button></div>
            <Field label="Embed code" htmlFor="embed"><textarea id="embed" readOnly className="h-20 w-full rounded-[5px] border border-line bg-wash p-2 font-mono text-xs" value={snippet} /></Field>
            <Button size="sm" variant="outline" onClick={async () => { if (await copyText(snippet)) toast.success("Embed code copied"); }}>Copy embed code</Button>
            {!readOnly && <Button size="sm" variant="ghost" onClick={() => setRotate(true)}><RefreshCw className="size-4" aria-hidden />Rotate link</Button>}
          </div>
        ) : <SkeletonRows rows={1} />}
      </Section>
      {owner && (
        <Section title="API keys" description="For your website, dialer or other tools. Keys are shown once and stored hashed. See /docs/API.md.">
          {newKey && (
            <div className="mb-4 rounded-[6px] border-2 border-ink p-4" data-testid="new-api-key">
              <p className="font-semibold">Copy this key now — it won&apos;t be shown again.</p>
              <code className="mt-2 block break-all rounded bg-wash p-2 text-sm">{newKey}</code>
              <Button size="sm" className="mt-2" onClick={async () => { if (await copyText(newKey)) toast.success("Key copied"); }}>Copy key</Button>
            </div>
          )}
          {!readOnly && (
            <div className="mb-3 flex max-w-lg gap-2">
              <Input aria-label="Key name" placeholder="e.g. Website" maxLength={60} value={keyName} onChange={(e) => setKeyName(e.target.value)} />
              <Button disabled={!keyName.trim()} onClick={async () => {
                const { data, error } = await sb().rpc("create_api_key", { p_org: orgId, p_name: keyName.trim() });
                if (error) return toast.error(errorMessage(error));
                setNewKey((data as { key: string }).key); setKeyName("");
                void qc.invalidateQueries({ queryKey: ["api-keys", orgId] });
              }}>Create key</Button>
            </div>
          )}
          <ul className="divide-y divide-line-soft rounded-[6px] border border-line text-sm">
            {(keys.data ?? []).map((k: { id: string; name: string; prefix: string; last_used_at: string | null; revoked_at: string | null; created_at: string }) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span><strong>{k.name}</strong> <code className="text-xs">{k.prefix}…</code> <span className="text-xs text-mute">· last used {formatRelative(k.last_used_at)}</span></span>
                {k.revoked_at ? <Badge tone="muted">Revoked</Badge> : !readOnly && <Button size="sm" variant="danger" onClick={async () => { const { error } = await sb().from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", k.id); if (error) toast.error(errorMessage(error)); else toast.success("Key revoked"); void qc.invalidateQueries({ queryKey: ["api-keys", orgId] }); }}>Revoke</Button>}
              </li>
            ))}
            {keys.data?.length === 0 && <li className="px-3 py-3 text-mute">No keys yet.</li>}
          </ul>
        </Section>
      )}
      {owner && (
        <Section title="Webhooks" description="We POST lead.created and stage.changed events to your HTTPS endpoint, signed with HMAC-SHA256 (X-Connex-Signature). Failed deliveries are retried 3 times.">
          {!readOnly && (
            <div className="mb-3 flex max-w-xl gap-2">
              <Input aria-label="Webhook URL" placeholder="https://example.com/connex" value={hookUrl} onChange={(e) => setHookUrl(e.target.value)} />
              <Button disabled={!/^https:\/\/[^\s]+\.[^\s]+/.test(hookUrl)} onClick={async () => {
                const { error } = await sb().from("webhooks").insert({ org_id: orgId, url: hookUrl.trim() });
                if (error) return toast.error(errorMessage(error));
                setHookUrl(""); toast.success("Webhook added"); void qc.invalidateQueries({ queryKey: ["webhooks", orgId] });
              }}>Add</Button>
            </div>
          )}
          <ul className="space-y-2 text-sm">
            {(hooks.data ?? []).map((h: { id: string; url: string; events: string[]; secret: string; active: boolean }) => (
              <li key={h.id} className="rounded-[5px] border border-line p-3">
                <p className="break-all font-semibold">{h.url}</p>
                <p className="text-xs text-mute">{h.events.join(", ")} · signing secret <button type="button" className="underline" onClick={async () => { if (await copyText(h.secret)) toast.success("Secret copied"); }}>copy</button></p>
                {!readOnly && <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="outline" onClick={async () => { await sb().from("webhooks").update({ active: !h.active }).eq("id", h.id); void qc.invalidateQueries({ queryKey: ["webhooks", orgId] }); }}>{h.active ? "Pause" : "Resume"}</Button>
                  <Button size="sm" variant="ghost" onClick={async () => { await sb().from("webhooks").delete().eq("id", h.id); void qc.invalidateQueries({ queryKey: ["webhooks", orgId] }); }}><Trash2 className="size-4" aria-hidden />Delete</Button>
                </div>}
              </li>
            ))}
          </ul>
          {(deliveries.data?.length ?? 0) > 0 && (
            <>
              <h3 className="mb-2 mt-5 text-sm font-semibold">Recent deliveries</h3>
              <ul className="divide-y divide-line-soft rounded-[6px] border border-line text-xs">
                {deliveries.data!.map((d: { id: string; event: string; status: string; attempts: number; response_code: number | null; last_error: string | null; created_at: string }) => (
                  <li key={d.id} className="flex flex-wrap justify-between gap-2 px-3 py-2"><span>{d.event} · {formatRelative(d.created_at)}</span>
                    <span><Badge tone={d.status === "succeeded" ? "green" : d.status === "failed" ? "red" : "outline"}>{d.status}</Badge> {d.response_code ?? ""} · {d.attempts} attempt{d.attempts === 1 ? "" : "s"}{d.last_error ? ` · ${d.last_error.slice(0, 60)}` : ""}</span></li>
                ))}
              </ul>
            </>
          )}
        </Section>
      )}
      <Confirm open={rotate} onOpenChange={setRotate} destructive title="Rotate the form link?" confirmLabel="Rotate"
        description="The old link and any embeds using it stop working immediately. Update your website with the new embed code."
        onConfirm={async () => { const { error } = await sb().rpc("rotate_form_token", { p_org: orgId }); if (error) return toast.error(errorMessage(error)); toast.success("New link created"); setRotate(false); void token.refetch(); }} />
    </div>
  );
}

export function DataSection() {
  const { orgId, ws } = useWorkspace();
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [subject, setSubject] = React.useState("");
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [ack, setAck] = React.useState(false);
  const reqs = useQuery({ queryKey: ["data-requests", orgId], queryFn: async () => (await sb().from("data_requests").select("id,type,status,subject,requested_at,due_by,completed_at,notes").eq("org_id", orgId).order("requested_at", { ascending: false })).data ?? [] });
  async function exportAll(kind: "json" | "csv") {
    setBusy(kind);
    const { data, error } = await sb().rpc("export_workspace", { p_org: orgId });
    setBusy(null);
    if (error) return toast.error(errorMessage(error));
    const d = data as Record<string, unknown>;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === "json") downloadFile(`connex-export-${stamp}.json`, JSON.stringify(d, null, 2), "application/json");
    else for (const t of ["leads", "contact_events", "tasks", "site_visits", "consents", "rival_listings", "quotes", "stage_history"]) {
      const rows = (d[t] as Array<Record<string, unknown>>) ?? [];
      if (rows.length) downloadFile(`connex-${t}-${stamp}.csv`, toCsv(rows));
    }
    toast.success("Export ready");
  }
  async function request(type: "erasure" | "workspace_deletion", subj: string | null) {
    setBusy(type);
    const { error } = await sb().rpc("request_data_action", { p_org: orgId, p_type: type, p_subject: subj });
    setBusy(null);
    if (error) return toast.error(errorMessage(error));
    toast.success("Request sent to Connex — we complete it within 30 days");
    setSubject(""); setConfirmDelete(false); setAck(false);
    void qc.invalidateQueries({ queryKey: ["data-requests", orgId] });
  }
  return (
    <div className="space-y-5">
      <Section title="Export your data" description="Everything in this workspace — leads, ledger, tasks, visits, consents, rival listings, quotes, audit log. Works even if your access has expired. Exports are recorded in the audit log.">
        <div className="flex flex-wrap gap-2">
          <Button loading={busy === "json"} onClick={() => exportAll("json")} data-testid="export-json">Download everything (JSON)</Button>
          <Button variant="outline" loading={busy === "csv"} onClick={() => exportAll("csv")}>Download CSV files</Button>
        </div>
      </Section>
      <Section title="Erase a person's data" description="When a lead asks to be forgotten. Connex removes their name, phone, email and notes and keeps only anonymous counts for reports. Done within 30 days.">
        <div className="flex max-w-xl gap-2">
          <Input aria-label="Phone (E.164), email or lead ID" placeholder="+919876543210 or email" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <Button variant="outline" loading={busy === "erasure"} disabled={subject.trim().length < 5} onClick={() => request("erasure", subject.trim())}>Request erasure</Button>
        </div>
      </Section>
      <Section title="Delete this workspace" description="Connex anonymises every lead, closes the workspace and confirms within 30 days. Download an export first.">
        <Button variant="danger" onClick={() => setConfirmDelete(true)}>Request workspace deletion</Button>
      </Section>
      <Section title="Requests">
        {(reqs.data ?? []).length === 0 ? <p className="text-sm text-mute">No requests yet.</p> : (
          <ul className="divide-y divide-line-soft rounded-[6px] border border-line text-sm">
            {reqs.data!.map((r: { id: string; type: string; status: string; subject: string | null; requested_at: string; due_by: string; completed_at: string | null }) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2 px-3 py-2"><span>{r.type.replace("_", " ")}{r.subject ? ` · ${r.subject}` : ""} · {formatDateTime(r.requested_at, ws.timezone)}</span>
                <span><Badge tone={r.status === "completed" ? "green" : "outline"}>{r.status}</Badge> <span className="text-xs text-mute">due {r.due_by}</span></span></li>
            ))}
          </ul>
        )}
      </Section>
      <Confirm open={confirmDelete} onOpenChange={setConfirmDelete} destructive title="Request deletion of this workspace?" confirmLabel="Send request" loading={busy === "workspace_deletion"}
        description="This cannot be reversed once Connex completes it." onConfirm={() => { if (!ack) return toast.error("Tick the box to confirm"); return request("workspace_deletion", null); }}>
        <Checkbox checked={ack} onChange={(e) => setAck(e.target.checked)} label="I have exported what I need and want this workspace deleted" />
      </Confirm>
    </div>
  );
}

const AUDIT_LABELS: Record<string, string> = {
  "auth.login": "Signed in", "auth.failed_login": "Failed sign-in", export: "Exported data", "lead.delete": "Deleted a lead", "lead.reassign": "Reassigned a lead",
  "lead.merge": "Merged leads", "role.change": "Changed a role", "stage.change": "Changed a stage", "consent.change": "Consent changed", "api_key.create": "Created an API key",
  "settings.change": "Changed settings", "import.commit": "Imported", "import.undo": "Undid an import", "rival.remove": "Removed a rival listing", "member.invite": "Added a member",
  "member.deactivate": "Deactivated a member", "member.activate": "Reactivated a member", "member.password_reset": "Reset a password",
};

export function AuditSection() {
  const { orgId, ws } = useWorkspace();
  const { members, memberName } = useOrgData();
  const [f, setF] = React.useState({ actor: "", action: "", from: "", to: "" });
  const [limit, setLimit] = React.useState(100);
  const q = useQuery({
    queryKey: ["audit", orgId, f, limit],
    placeholderData: (p) => p,
    queryFn: async () => {
      let query = sb().from("audit_log").select("id,actor_id,actor_label,action,entity,entity_id,diff,at").eq("org_id", orgId).order("at", { ascending: false }).limit(limit);
      if (f.actor) query = query.eq("actor_id", f.actor);
      if (f.action) query = query.eq("action", f.action);
      if (f.from) query = query.gte("at", f.from);
      if (f.to) query = query.lt("at", new Date(new Date(f.to).getTime() + 86400e3).toISOString());
      const { data, error } = await query;
      if (error) throw error;
      return data as Array<{ id: number; actor_id: string | null; actor_label: string | null; action: string; entity: string | null; entity_id: string | null; diff: Record<string, unknown> | null; at: string }>;
    },
  });
  return (
    <Section title="Audit log" description="A permanent, read-only record of sign-ins, exports, deletions, reassignments, role, stage and consent changes, imports, API keys, settings and rival removals.">
      <div className="mb-3 flex flex-wrap gap-2">
        <Select aria-label="User" className="h-10 w-auto text-sm" value={f.actor} onChange={(e) => setF({ ...f, actor: e.target.value })}><option value="">Everyone</option>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</Select>
        <Select aria-label="Action" className="h-10 w-auto text-sm" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })}><option value="">All actions</option>{Object.entries(AUDIT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Input aria-label="From date" type="date" className="h-10 w-auto text-sm" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        <Input aria-label="To date" type="date" className="h-10 w-auto text-sm" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
      </div>
      {q.isLoading ? <SkeletonRows rows={5} /> : (
        <div className="overflow-x-auto rounded-[6px] border border-line">
          <table className="w-full text-left text-sm" data-testid="audit-table">
            <thead className="border-b border-line bg-wash text-[12px] uppercase tracking-wide text-mute"><tr>{["When", "Who", "What", "Details"].map((h) => <th key={h} scope="col" className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {(q.data ?? []).map((a) => (
                <tr key={a.id} className="border-b border-line-soft last:border-0 align-top">
                  <td className="whitespace-nowrap px-3 py-2">{formatDateTime(a.at, ws.timezone)}</td>
                  <td className="px-3 py-2">{a.actor_id ? memberName(a.actor_id) !== "—" ? memberName(a.actor_id) : a.actor_label : a.actor_label ?? "system"}</td>
                  <td className="px-3 py-2">{AUDIT_LABELS[a.action] ?? a.action}</td>
                  <td className="max-w-md px-3 py-2 text-xs text-mute">{a.entity ? `${a.entity}${a.entity_id ? ` ${a.entity_id.slice(0, 8)}` : ""}` : ""}{a.diff && a.action !== "settings.change" ? ` · ${JSON.stringify(a.diff).slice(0, 140)}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {q.data?.length === 0 && <p className="p-4 text-sm text-mute">Nothing matches these filters.</p>}
        </div>
      )}
      {q.data?.length === limit && <Button variant="outline" className="mt-3" onClick={() => setLimit((l) => l + 100)}>Load more</Button>}
    </Section>
  );
}
