"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageCircle } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { downloadFile, errorMessage, generateTempPassword, cn } from "@/lib/utils";
import { formatDate, formatDateTime, formatRelative } from "@/lib/time";
import { formatMoneyExact, parseMoneyInput } from "@/lib/money";
import { whatsAppLink, formatPhone } from "@/lib/phone";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, Card, EmptyState, ErrorState, PageHeader, SkeletonRows, StatTile } from "@/components/ui/misc";
import { Confirm } from "@/components/ui/dialog";
import { CredentialsCard } from "@/components/app/settings/sections-admin";

const sb = () => supabaseBrowser();
const TZ = "Asia/Kolkata";

type OrgRow = { id: string; name: string; city: string | null; country: string; status: string; expired: boolean; seat_limit: number | null; seats_used: number; valid_until: string | null; last_active_at: string | null; is_demo: boolean; leads: number; created_at: string };

function statusTone(o: { status: string; expired: boolean }) {
  return o.status === "suspended" ? "red" : o.status === "expired" || o.expired ? "amber" : "green";
}

export function AdminHome() {
  const [q, setQ] = React.useState("");
  const [status, setStatus] = React.useState("");
  const stats = useQuery({ queryKey: ["admin", "stats"], queryFn: async () => { const { data, error } = await sb().rpc("admin_stats"); if (error) throw error; return data as Record<string, number>; } });
  const orgs = useQuery({
    queryKey: ["admin", "orgs", q, status],
    placeholderData: (p) => p,
    queryFn: async () => { const { data, error } = await sb().rpc("admin_list_orgs", { p_q: q || null, p_status: status || null }); if (error) throw error; return data as OrgRow[]; },
  });
  const s = stats.data;
  return (
    <div>
      <PageHeader title="Customers" actions={<Button asChild><Link href="/admin/customers/new">New workspace</Link></Button>} />
      {s && (
        <div className="mb-6 grid grid-cols-2 overflow-hidden rounded-[6px] bg-ink sm:grid-cols-4 lg:grid-cols-8" data-testid="admin-stats">
          <StatTile label="Customers" value={s.orgs} sub={`${s.orgs_active} active`} />
          <StatTile label="Active users 7d" value={s.active_users_7d} />
          <StatTile label="Leads 7d" value={s.leads_7d} sub={`${s.leads_30d} in 30 d`} />
          <StatTile label="Contacts 7d" value={s.contact_events_7d} sub={`${s.contact_events_30d} in 30 d`} />
          <StatTile label="Webhook failures" value={s.webhook_failures_7d} tone={s.webhook_failures_7d ? "red" : undefined} sub="7 days" />
          <StatTile label="Import errors" value={s.import_failures_7d} sub="7 days" />
          <StatTile label="New demo requests" value={s.demo_requests_new} tone={s.demo_requests_new ? "red" : undefined} />
          <StatTile label="Open requests" value={s.data_requests_open + s.takedowns_open} sub="data + takedowns" />
        </div>
      )}
      <div className="mb-3 flex flex-wrap gap-2">
        <Input aria-label="Search customers" placeholder="Search name or city" className="h-10 w-64" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Status" className="h-10 w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="expired">Expired</option></Select>
      </div>
      {orgs.isLoading && <SkeletonRows rows={5} />}
      {orgs.isError && <ErrorState message={errorMessage(orgs.error)} onRetry={() => orgs.refetch()} />}
      {orgs.data && (
        <div className="overflow-x-auto rounded-[6px] border border-line">
          <table className="w-full text-left text-sm" data-testid="admin-orgs">
            <thead className="border-b border-line bg-wash text-[12px] uppercase tracking-wide text-mute"><tr>{["Workspace", "Status", "Seats", "Valid until", "Last active", "Leads", "Created"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {orgs.data.map((o) => (
                <tr key={o.id} className="border-b border-line-soft last:border-0">
                  <td className="px-3 py-2.5"><Link href={`/admin/customers/${o.id}`} className="font-semibold hover:underline">{o.name}</Link><div className="text-xs text-mute">{o.city ?? ""} · {o.country}{o.is_demo ? " · demo" : ""}</div></td>
                  <td className="px-3 py-2.5"><Badge tone={statusTone(o)} className="capitalize">{o.expired && o.status === "active" ? "expired (date)" : o.status}</Badge></td>
                  <td className="tabular px-3 py-2.5">{o.seats_used}{o.seat_limit ? ` / ${o.seat_limit}` : ""}</td>
                  <td className="px-3 py-2.5">{o.valid_until ?? "—"}</td>
                  <td className="px-3 py-2.5 text-mute">{formatRelative(o.last_active_at)}</td>
                  <td className="tabular px-3 py-2.5">{o.leads}</td>
                  <td className="px-3 py-2.5 text-mute">{formatDate(o.created_at, TZ)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {orgs.data.length === 0 && <p className="p-4 text-sm text-mute">No workspaces match.</p>}
        </div>
      )}
    </div>
  );
}

export function NewCustomer() {
  const router = useRouter();
  const [v, setV] = React.useState(() => ({ name: "", city: "", country: "IN", timezone: "Asia/Kolkata", currency: "INR", seat_limit: "5", valid_until: new Date(Date.now() + 30 * 86400e3).toISOString().slice(0, 10), rival_cap: "", portal_manual_allowed: false, owner_name: "", owner_email: "" }));
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<null | { orgId: string; password: string | null }>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  if (done) {
    return (
      <div className="max-w-xl space-y-4">
        <PageHeader title="Workspace created" sub={v.name} />
        {done.password ? <CredentialsCard name={v.owner_name} email={v.owner_email.trim().toLowerCase()} password={done.password} org={v.name} title="Owner login" />
          : <p className="text-sm">{v.owner_email} already had a Connex login and is now the owner of this workspace.</p>}
        <div className="flex gap-2"><Button asChild><Link href={`/admin/customers/${done.orgId}`}>Open workspace</Link></Button><Button variant="outline" onClick={() => router.push("/admin")}>Back to customers</Button></div>
      </div>
    );
  }
  return (
    <div className="max-w-3xl">
      <PageHeader title="New customer workspace" sub="Creates the workspace with default stages, sources, reasons and consent text, plus the owner's login." />
      <Card className="grid gap-4 p-5 sm:grid-cols-2">
        <Field label="Brokerage name" htmlFor="nw-name" required><Input id="nw-name" value={v.name} onChange={set("name")} /></Field>
        <Field label="City" htmlFor="nw-city"><Input id="nw-city" value={v.city} onChange={set("city")} /></Field>
        <Field label="Country" htmlFor="nw-country"><Select id="nw-country" value={v.country} onChange={set("country")}><option value="IN">India</option><option value="AE">UAE</option><option value="GB">United Kingdom</option><option value="US">United States</option></Select></Field>
        <Field label="Time zone" htmlFor="nw-tz"><Select id="nw-tz" value={v.timezone} onChange={set("timezone")}>{["Asia/Kolkata", "Asia/Dubai", "Europe/London", "America/New_York"].map((t) => <option key={t}>{t}</option>)}</Select></Field>
        <Field label="Currency" htmlFor="nw-cur"><Select id="nw-cur" value={v.currency} onChange={set("currency")}><option>INR</option><option>USD</option><option>GBP</option></Select></Field>
        <Field label="Seat limit" htmlFor="nw-seats"><Input id="nw-seats" type="number" min={1} value={v.seat_limit} onChange={set("seat_limit")} /></Field>
        <Field label="Valid until" htmlFor="nw-valid" hint="Leave empty for no end date."><Input id="nw-valid" type="date" value={v.valid_until} onChange={set("valid_until")} /></Field>
        <Field label="Rival entries cap" htmlFor="nw-cap" hint="Empty = unlimited"><Input id="nw-cap" type="number" min={1} value={v.rival_cap} onChange={set("rival_cap")} /></Field>
        <div className="sm:col-span-2"><Checkbox checked={v.portal_manual_allowed} onChange={(e) => setV({ ...v, portal_manual_allowed: e.target.checked })} label="Allow the “Portal (manual)” rival source (India only; the owner must still accept it)" /></div>
        <Field label="Owner name" htmlFor="nw-oname" required><Input id="nw-oname" value={v.owner_name} onChange={set("owner_name")} /></Field>
        <Field label="Owner email" htmlFor="nw-oemail" required><Input id="nw-oemail" type="email" value={v.owner_email} onChange={set("owner_email")} /></Field>
        {err && <p role="alert" className="text-sm font-medium text-red sm:col-span-2">{err}</p>}
        <div className="sm:col-span-2"><Button loading={busy} data-testid="create-workspace" onClick={async () => {
          setErr(null);
          if (v.name.trim().length < 2 || v.owner_name.trim().length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.owner_email.trim())) return setErr("Fill in the brokerage name, owner name and a valid owner email.");
          setBusy(true);
          const password = generateTempPassword();
          const { data, error } = await sb().rpc("admin_create_org", { p: {
            name: v.name.trim(), city: v.city.trim(), country: v.country, timezone: v.timezone, currency: v.currency, seat_limit: v.seat_limit, valid_until: v.valid_until,
            features: { rival_entries_cap: v.rival_cap ? Number(v.rival_cap) : null, portal_manual_allowed: v.portal_manual_allowed }, owner_name: v.owner_name.trim(), owner_email: v.owner_email.trim(), temp_password: password,
          } });
          setBusy(false);
          if (error) return setErr(errorMessage(error));
          const r = data as { org_id: string; existing_user: boolean };
          setDone({ orgId: r.org_id, password: r.existing_user ? null : password });
        }}>Create workspace</Button></div>
      </Card>
    </div>
  );
}

type OrgDetail = {
  org: { id: string; name: string; city: string | null; country: string; status: string; seat_limit: number | null; valid_until: string | null; features: { rival_entries_cap: number | null; portal_manual_allowed: boolean }; is_demo: boolean; created_at: string; last_active_at: string | null };
  internal_notes: string; seats_used: number; leads: number; contact_events_30d: number;
  members: Array<{ user_id: string; name: string; email: string; role: string; status: string; last_sign_in_at: string | null }>;
  payments: Array<{ id: string; paid_on: string; amount: number; currency: string; mode: string | null; note: string | null }>;
  data_requests: Array<{ id: string; type: string; status: string; subject: string | null; requested_at: string; due_by: string }>;
};

export function CustomerDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "org", id], queryFn: async () => { const { data, error } = await sb().rpc("admin_get_org", { p_org: id }); if (error) throw error; return data as OrgDetail | null; } });
  const [edit, setEdit] = React.useState<null | { status: string; seat_limit: string; valid_until: string; rival_cap: string; portal: boolean; notes: string }>(null);
  const [pay, setPay] = React.useState({ paid_on: new Date().toISOString().slice(0, 10), amount: "", currency: "INR", mode: "UPI", note: "" });
  const [creds, setCreds] = React.useState<{ name: string; email: string; password: string } | null>(null);
  const [resetFor, setResetFor] = React.useState<OrgDetail["members"][number] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const d = q.data;
  if (d && !edit) setEdit({ status: d.org.status, seat_limit: d.org.seat_limit?.toString() ?? "", valid_until: d.org.valid_until ?? "", rival_cap: d.org.features?.rival_entries_cap?.toString() ?? "", portal: !!d.org.features?.portal_manual_allowed, notes: d.internal_notes ?? "" });
  if (q.isLoading) return <SkeletonRows rows={6} />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  if (!d || !edit) return <EmptyState title="Workspace not found" />;
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["admin"] }); };
  const extend = (days: number) => {
    const base = edit.valid_until && new Date(edit.valid_until) > new Date() ? new Date(edit.valid_until) : new Date();
    setEdit({ ...edit, valid_until: new Date(base.getTime() + days * 86400e3).toISOString().slice(0, 10) });
  };
  return (
    <div>
      <PageHeader title={d.org.name} sub={`${d.org.city ?? ""} · ${d.org.country} · created ${formatDate(d.org.created_at, TZ)} · last active ${formatRelative(d.org.last_active_at)}${d.org.is_demo ? " · demo workspace" : ""}`}
        actions={<Button variant="outline" onClick={async () => {
          const { data, error } = await sb().rpc("admin_export_org", { p_org: id });
          if (error) return toast.error(errorMessage(error));
          downloadFile(`connex-${d.org.name.replace(/\W+/g, "-").toLowerCase()}-export.json`, JSON.stringify(data, null, 2), "application/json");
          toast.success("Export downloaded (recorded in the audit log)");
        }}>Export workspace data</Button>} />
      <div className="mb-5 grid grid-cols-3 overflow-hidden rounded-[6px] bg-ink">
        <StatTile label="Seats used" value={`${d.seats_used}${d.org.seat_limit ? ` / ${d.org.seat_limit}` : ""}`} />
        <StatTile label="Leads" value={d.leads} />
        <StatTile label="Contacts (30 d)" value={d.contact_events_30d} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">Access</h2>
          <Field label="Status" htmlFor="ad-status" hint="Suspended: users can't sign in. Expired: read-only, export still works. Nothing is ever deleted automatically.">
            <Select id="ad-status" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })} data-testid="admin-status"><option value="active">Active</option><option value="suspended">Suspended</option><option value="expired">Expired</option></Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Seat limit" htmlFor="ad-seats"><Input id="ad-seats" type="number" min={1} value={edit.seat_limit} onChange={(e) => setEdit({ ...edit, seat_limit: e.target.value })} data-testid="admin-seats" /></Field>
            <Field label="Valid until" htmlFor="ad-valid"><Input id="ad-valid" type="date" value={edit.valid_until} onChange={(e) => setEdit({ ...edit, valid_until: e.target.value })} /></Field>
          </div>
          <div className="flex gap-2">{[30, 90, 365].map((n) => <Button key={n} size="sm" variant="outline" onClick={() => extend(n)}>+{n} d</Button>)}<Button size="sm" variant="ghost" onClick={() => setEdit({ ...edit, valid_until: "" })}>No end date</Button></div>
          <Field label="Rival entries cap" htmlFor="ad-cap" hint="Empty = unlimited"><Input id="ad-cap" type="number" min={1} value={edit.rival_cap} onChange={(e) => setEdit({ ...edit, rival_cap: e.target.value })} /></Field>
          <Checkbox checked={edit.portal} onChange={(e) => setEdit({ ...edit, portal: e.target.checked })} label="Portal (manual) source allowed" />
          <Field label="Internal notes (never shown to the customer)" htmlFor="ad-notes"><Textarea id="ad-notes" rows={3} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
          <Button loading={busy} data-testid="admin-save" onClick={async () => {
            setBusy(true);
            const { error } = await sb().rpc("admin_update_org", { p_org: id, p: { status: edit.status, seat_limit: edit.seat_limit, valid_until: edit.valid_until, features: { rival_entries_cap: edit.rival_cap ? Number(edit.rival_cap) : null, portal_manual_allowed: edit.portal }, internal_notes: edit.notes } });
            setBusy(false);
            if (error) return toast.error(errorMessage(error));
            toast.success("Saved"); refresh();
          }}>Save access settings</Button>
        </Card>
        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Members</h2>
            <ul className="divide-y divide-line-soft text-sm">
              {d.members.map((m) => (
                <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><strong>{m.name || m.email}</strong> <span className="capitalize text-mute">· {m.role}{m.status !== "active" ? " · deactivated" : ""}</span><span className="block text-xs text-mute">{m.email} · last sign-in {formatRelative(m.last_sign_in_at)}</span></span>
                  <Button size="sm" variant="ghost" onClick={() => setResetFor(m)}>Reset password</Button>
                </li>
              ))}
            </ul>
            {creds && <div className="mt-3"><CredentialsCard {...creds} org={d.org.name} title={`New temporary password for ${creds.name}`} /></div>}
          </Card>
          <Card className="p-5">
            <h2 className="mb-1 font-semibold">Payments log</h2>
            <p className="mb-3 text-xs text-mute">Manual records for your bookkeeping. Never shown to the customer.</p>
            <ul className="mb-3 divide-y divide-line-soft text-sm">
              {d.payments.map((p) => <li key={p.id} className="flex justify-between gap-2 py-1.5"><span>{p.paid_on} · {p.mode ?? ""} {p.note ? `· ${p.note}` : ""}</span><span className="flex items-center gap-2"><strong className="tabular">{formatMoneyExact(p.amount, p.currency)}</strong>
                <button type="button" className="text-xs text-mute underline" onClick={async () => { const { error } = await sb().rpc("admin_delete_payment", { p_id: p.id }); if (error) toast.error(errorMessage(error)); refresh(); }}>remove</button></span></li>)}
              {d.payments.length === 0 && <li className="py-1.5 text-mute">No payments recorded.</li>}
            </ul>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Input aria-label="Paid on" type="date" value={pay.paid_on} onChange={(e) => setPay({ ...pay, paid_on: e.target.value })} />
              <Input aria-label="Amount" placeholder="e.g. 4999" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
              <Select aria-label="Currency" value={pay.currency} onChange={(e) => setPay({ ...pay, currency: e.target.value })}><option>INR</option><option>USD</option><option>GBP</option></Select>
              <Input aria-label="Mode" placeholder="UPI / bank" value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })} />
              <Input aria-label="Note" className="col-span-2 sm:col-span-3" placeholder="Note" value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} />
              <Button onClick={async () => {
                const amt = parseMoneyInput(pay.amount);
                if (!amt.ok) return toast.error(amt.error);
                const { error } = await sb().rpc("admin_add_payment", { p_org: id, p: { ...pay, amount: amt.minor } });
                if (error) return toast.error(errorMessage(error));
                setPay({ ...pay, amount: "", note: "" }); toast.success("Payment logged"); refresh();
              }}>Log payment</Button>
            </div>
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Data requests</h2>
            {d.data_requests.length === 0 ? <p className="text-sm text-mute">None.</p> : <DataRequestList rows={d.data_requests.map((r) => ({ ...r, org_name: d.org.name }))} onDone={refresh} />}
          </Card>
        </div>
      </div>
      <Confirm open={!!resetFor} onOpenChange={(o) => !o && setResetFor(null)} title={`Reset password for ${resetFor?.name || resetFor?.email}?`} confirmLabel="Reset"
        description="Their current password stops working; they must choose a new one at next sign-in."
        onConfirm={async () => {
          if (!resetFor) return;
          const password = generateTempPassword();
          const { error } = await sb().rpc("admin_reset_password", { p_org: id, p_user: resetFor.user_id, p_temp_password: password });
          if (error) return toast.error(errorMessage(error));
          setCreds({ name: resetFor.name || resetFor.email, email: resetFor.email, password }); setResetFor(null);
        }} />
    </div>
  );
}

function DataRequestList({ rows, onDone }: { rows: Array<{ id: string; type: string; status: string; subject: string | null; requested_at: string; due_by: string; org_name?: string }>; onDone: () => void }) {
  const [confirm, setConfirm] = React.useState<{ id: string; type: string; subject: string | null } | null>(null);
  return (
    <>
      <ul className="divide-y divide-line-soft text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>{r.org_name ? <strong>{r.org_name} · </strong> : null}{r.type.replace("_", " ")}{r.subject ? ` · ${r.subject}` : ""}<span className="block text-xs text-mute">requested {formatDateTime(r.requested_at, TZ)} · due {r.due_by}</span></span>
            <span className="flex items-center gap-2"><Badge tone={r.status === "completed" ? "green" : r.status === "rejected" ? "muted" : "amber"}>{r.status}</Badge>
              {r.status !== "completed" && r.status !== "rejected" && <>
                <Button size="sm" variant={r.type === "export" ? "outline" : "danger"} onClick={() => setConfirm(r)}>{r.type === "export" ? "Mark done" : "Fulfil"}</Button>
                <Button size="sm" variant="ghost" onClick={async () => { const { error } = await sb().rpc("admin_fulfil_data_request", { p_id: r.id, p_status: "rejected", p_notes: "Rejected by Connex" }); if (error) toast.error(errorMessage(error)); onDone(); }}>Reject</Button>
              </>}
            </span>
          </li>
        ))}
      </ul>
      <Confirm open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)} destructive={confirm?.type !== "export"} title={confirm?.type === "erasure" ? "Erase this person's data?" : confirm?.type === "workspace_deletion" ? "Erase and close this workspace?" : "Mark export request done?"}
        description={confirm?.type === "erasure" ? `Anonymises every lead matching “${confirm.subject}” (name, phone, email, notes). Counts in reports are kept. Irreversible.` : confirm?.type === "workspace_deletion" ? "Anonymises every lead and suspends the workspace. Irreversible." : "Send the customer their export, then mark this done."}
        confirmLabel="Confirm" onConfirm={async () => {
          if (!confirm) return;
          const { data, error } = await sb().rpc("admin_fulfil_data_request", { p_id: confirm.id, p_status: "completed", p_notes: null });
          if (error) return toast.error(errorMessage(error));
          toast.success(`Done${(data as { records_anonymised: number }).records_anonymised ? ` — ${(data as { records_anonymised: number }).records_anonymised} record(s) anonymised` : ""}`);
          setConfirm(null); onDone();
        }} />
    </>
  );
}

type Demo = { id: string; name: string; brokerage: string; city: string; team_size: string; phone: string; best_time: string | null; message: string | null; status: string; notes: string | null; created_at: string };

export function DemoRequests() {
  const [status, setStatus] = React.useState("");
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "demo", status], queryFn: async () => { const { data, error } = await sb().rpc("admin_list_demo_requests", { p_status: status || null }); if (error) throw error; return data as Demo[]; } });
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  return (
    <div>
      <PageHeader title="Demo requests" actions={<Select aria-label="Status" className="h-10 w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{["new", "contacted", "demo_done", "won", "lost"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</Select>} />
      {q.isLoading && <SkeletonRows rows={4} />}
      {q.data?.length === 0 && <EmptyState title="No demo requests yet" body="Requests from the /demo page land here." />}
      <ul className="space-y-3">
        {q.data?.map((d) => (
          <li key={d.id}><Card className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{d.name} · {d.brokerage}</p>
                <p className="text-sm text-mute">{d.city} · team {d.team_size} · {formatPhone(d.phone)} · best time {d.best_time ?? "any"} · {formatDateTime(d.created_at, TZ)}</p>
                {d.message && <p className="mt-2 text-sm">{d.message}</p>}
              </div>
              <div className="flex items-center gap-2">
                <Button asChild size="sm" variant="outline"><a href={whatsAppLink(d.phone, `Hi ${d.name.split(" ")[0]}, thanks for asking for a Connex demo. When suits you this week?`)} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4" aria-hidden />WhatsApp</a></Button>
                <Select aria-label={`Status for ${d.name}`} className={cn("h-9 w-36 text-sm", d.status === "new" && "border-red")} value={d.status}
                  onChange={async (e) => { const { error } = await sb().rpc("admin_update_demo_request", { p_id: d.id, p_status: e.target.value, p_notes: notes[d.id] ?? d.notes }); if (error) toast.error(errorMessage(error)); void qc.invalidateQueries({ queryKey: ["admin"] }); }}>
                  {["new", "contacted", "demo_done", "won", "lost"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                </Select>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Input aria-label={`Notes for ${d.name}`} placeholder="Notes" value={notes[d.id] ?? d.notes ?? ""} onChange={(e) => setNotes({ ...notes, [d.id]: e.target.value })} />
              <Button size="sm" variant="outline" onClick={async () => { const { error } = await sb().rpc("admin_update_demo_request", { p_id: d.id, p_status: d.status, p_notes: notes[d.id] ?? "" }); if (error) toast.error(errorMessage(error)); else toast.success("Notes saved"); }}>Save</Button>
            </div>
          </Card></li>
        ))}
      </ul>
    </div>
  );
}

export function RequestsInbox() {
  const qc = useQueryClient();
  const dr = useQuery({ queryKey: ["admin", "data-requests"], queryFn: async () => { const { data, error } = await sb().rpc("admin_list_data_requests"); if (error) throw error; return data as Array<{ id: string; type: string; status: string; subject: string | null; requested_at: string; due_by: string; org_name: string }>; } });
  const td = useQuery({ queryKey: ["admin", "takedowns"], queryFn: async () => { const { data, error } = await sb().rpc("admin_list_takedowns"); if (error) throw error; return data as Array<{ id: string; name: string; contact: string; agency: string | null; details: string; status: string; created_at: string }>; } });
  return (
    <div className="space-y-6">
      <PageHeader title="Data & takedown requests" sub="Data requests must be completed within 30 days; rival-listing takedowns within 72 hours." />
      <Card className="p-5"><h2 className="mb-3 font-semibold">Data requests (export / erasure / workspace deletion)</h2>
        {dr.data?.length === 0 ? <p className="text-sm text-mute">None.</p> : <DataRequestList rows={dr.data ?? []} onDone={() => void qc.invalidateQueries({ queryKey: ["admin"] })} />}</Card>
      <Card className="p-5"><h2 className="mb-3 font-semibold">Takedown requests (from /data-policy)</h2>
        {td.data?.length === 0 ? <p className="text-sm text-mute">None.</p> : (
          <ul className="divide-y divide-line-soft text-sm">{td.data?.map((t) => (
            <li key={t.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <span className="max-w-2xl"><strong>{t.name}</strong>{t.agency ? ` · ${t.agency}` : ""} · {t.contact}<span className="block text-xs text-mute">{formatDateTime(t.created_at, TZ)} — respond within 72 h</span><span className="mt-1 block">{t.details}</span></span>
              <Select aria-label="Takedown status" className="h-9 w-36 text-sm" value={t.status} onChange={async (e) => { const { error } = await sb().rpc("admin_update_takedown", { p_id: t.id, p_status: e.target.value }); if (error) toast.error(errorMessage(error)); void qc.invalidateQueries({ queryKey: ["admin"] }); }}>
                {["new", "in_review", "removed", "rejected"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
              </Select>
            </li>
          ))}</ul>
        )}</Card>
    </div>
  );
}

export function AdminAudit() {
  const q = useQuery({ queryKey: ["admin", "audit"], queryFn: async () => { const { data, error } = await sb().rpc("admin_audit_log", { p_limit: 300 }); if (error) throw error; return data as Array<{ id: number; action: string; actor_label: string | null; org_name: string | null; diff: unknown; at: string }>; } });
  return (
    <div>
      <PageHeader title="Admin audit" sub="Every action taken in this console." />
      {q.isLoading ? <SkeletonRows rows={5} /> : (
        <div className="overflow-x-auto rounded-[6px] border border-line">
          <table className="w-full text-left text-sm"><thead className="border-b border-line bg-wash text-[12px] uppercase tracking-wide text-mute"><tr>{["When", "Who", "Action", "Workspace", "Details"].map((h) => <th key={h} scope="col" className="px-3 py-2.5">{h}</th>)}</tr></thead>
            <tbody>{(q.data ?? []).map((a) => <tr key={a.id} className="border-b border-line-soft"><td className="whitespace-nowrap px-3 py-2">{formatDateTime(a.at, TZ)}</td><td className="px-3 py-2">{a.actor_label}</td><td className="px-3 py-2">{a.action.replace("admin.", "")}</td><td className="px-3 py-2">{a.org_name ?? "—"}</td><td className="max-w-md truncate px-3 py-2 text-xs text-mute">{a.diff ? JSON.stringify(a.diff).slice(0, 160) : ""}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
