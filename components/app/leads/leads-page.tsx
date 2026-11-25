"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type RowSelectionState, type VisibilityState } from "@tanstack/react-table";
import { toast } from "sonner";
import * as Popover from "@radix-ui/react-popover";
import { ArrowDown, ArrowUp, Columns3, Download, Flame, KanbanSquare, List, Plus, Save, SlidersHorizontal, Trash2, Upload, X } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { PRESET_VIEWS, activeFilterCount, filterFromParams, paramsFromSaved, savedFromParams, setParam } from "@/lib/lead-filters";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatRelative, formatDateTime } from "@/lib/time";
import { propertyTypeLabel, CONSENT_STATUS, PROPERTY_TYPES } from "@/lib/labels";
import { cn, downloadFile, errorMessage, toCsv } from "@/lib/utils";
import { useIsDesktop } from "@/lib/use-media";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { MoneyInput } from "@/components/ui/inputs";
import { Modal, Confirm } from "@/components/ui/dialog";
import { Badge, EmptyState, ErrorState, PageHeader, SkeletonRows, StageChip } from "@/components/ui/misc";
import { useOrgData, useWorkspace } from "../workspace";
import { useLeadForm } from "../lead-form";
import { ContactButtons } from "../contact-buttons";
import { LastContact, type LeadCard } from "../today";
import { KanbanBoard } from "./kanban";

const PAGE = 50;
const COLS_KEY = "cx_lead_columns";

export function LeadsPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { orgId, can, readOnly, me } = useWorkspace();
  const { openCreate } = useLeadForm();
  const mode = sp.get("mode") === "kanban" ? "kanban" : "list";
  const view = sp.get("view") ?? "all";
  const filter = React.useMemo(() => filterFromParams(sp), [sp]);
  const sort = sp.get("sort") ?? "created_at";
  const desc = sp.get("dir") !== "asc";
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const nav = (next: URLSearchParams) => router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  const [q, setQ] = React.useState(sp.get("q") ?? "");
  React.useEffect(() => {
    const t = setTimeout(() => { if ((sp.get("q") ?? "") !== q) nav(setParam(sp, "q", q || null)); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const saved = useQuery({
    queryKey: ["saved-views", orgId],
    queryFn: async () => {
      const { data, error } = await supabaseBrowser().from("saved_views").select("id,name,filters").eq("org_id", orgId).eq("user_id", me.user_id).order("created_at");
      if (error) throw error;
      return data as Array<{ id: string; name: string; filters: Record<string, string | string[]> }>;
    },
  });

  const list = useQuery({
    queryKey: ["leads", orgId, "list", filter, sort, desc, page],
    enabled: mode === "list",
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabaseBrowser().rpc("search_leads", { p_org: orgId, p_f: filter, p_sort: sort, p_desc: desc, p_limit: PAGE, p_offset: (page - 1) * PAGE });
      if (error) throw error;
      return data as { rows: LeadCard[]; total: number };
    },
  });

  const [saveOpen, setSaveOpen] = React.useState(false);
  const filtersN = activeFilterCount(sp);

  return (
    <div>
      <PageHeader
        title="Leads"
        sub={list.data && mode === "list" ? `${list.data.total.toLocaleString("en-IN")} lead${list.data.total === 1 ? "" : "s"}` : undefined}
        actions={
          <>
            <div className="flex rounded-[5px] border border-line p-0.5" role="group" aria-label="Layout">
              <Button size="sm" variant={mode === "list" ? "primary" : "ghost"} aria-pressed={mode === "list"} onClick={() => nav(setParam(sp, "mode", null))}><List className="size-4" aria-hidden />List</Button>
              <Button size="sm" variant={mode === "kanban" ? "primary" : "ghost"} aria-pressed={mode === "kanban"} onClick={() => nav(setParam(sp, "mode", "kanban"))} data-testid="kanban-toggle"><KanbanSquare className="size-4" aria-hidden />Kanban</Button>
            </div>
            {can("import.create") && !readOnly && <Button asChild size="sm" variant="outline"><Link href="/app/leads/import"><Upload className="size-4" aria-hidden />Import</Link></Button>}
            {!readOnly && <Button size="sm" onClick={() => openCreate()}><Plus className="size-4" aria-hidden />Add lead</Button>}
          </>
        }
      />

      {/* views */}
      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" role="tablist" aria-label="Saved views">
        {PRESET_VIEWS.map((v) => (
          <button key={v.key} type="button" role="tab" aria-selected={view === v.key && !sp.get("saved")}
            onClick={() => { const n = new URLSearchParams(); if (v.key !== "all") n.set("view", v.key); if (mode === "kanban") n.set("mode", "kanban"); nav(n); }}
            className={cn("h-9 shrink-0 rounded-[5px] border px-3 text-sm font-semibold", view === v.key && !sp.get("saved") ? "border-ink bg-ink text-paper" : "border-line hover:bg-wash")}>
            {v.label}
          </button>
        ))}
        {saved.data?.map((s) => (
          <span key={s.id} className={cn("flex h-9 shrink-0 items-center rounded-[5px] border text-sm font-semibold", sp.get("saved") === s.id ? "border-ink bg-ink text-paper" : "border-line")}>
            <button type="button" role="tab" aria-selected={sp.get("saved") === s.id} className="h-full px-3" onClick={() => { const n = paramsFromSaved(s.filters); n.set("saved", s.id); if (mode === "kanban") n.set("mode", "kanban"); nav(n); }}>{s.name}</button>
            <button type="button" aria-label={`Delete view ${s.name}`} className="h-full pr-2 opacity-60 hover:opacity-100"
              onClick={async () => { await supabaseBrowser().from("saved_views").delete().eq("id", s.id); void saved.refetch(); }}><X className="size-3.5" aria-hidden /></button>
          </span>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input aria-label="Search leads" placeholder="Search name, phone, email…" className="h-10 w-full sm:w-72" value={q} onChange={(e) => setQ(e.target.value)} data-testid="leads-search" />
        <FiltersButton count={filtersN} />
        {filtersN > 0 && <Button size="sm" variant="ghost" onClick={() => { const n = new URLSearchParams(); if (sp.get("view")) n.set("view", sp.get("view")!); if (mode === "kanban") n.set("mode", "kanban"); nav(n); }}>Clear filters</Button>}
        {(filtersN > 0 || sp.get("q")) && <Button size="sm" variant="ghost" onClick={() => setSaveOpen(true)}><Save className="size-4" aria-hidden />Save view</Button>}
        {sp.get("import") && <Badge tone="outline">From one import <Link className="ml-1 underline" href="/app/leads">clear</Link></Badge>}
      </div>

      {mode === "kanban" ? <KanbanBoard filter={filter} /> : (
        <LeadsTable data={list.data} isLoading={list.isLoading} error={list.error} refetch={() => list.refetch()} filter={filter}
          sort={sort} desc={desc} page={page}
          onSort={(col) => { let n = setParam(sp, "sort", col); n = setParam(n, "dir", sort === col && desc ? "asc" : null); nav(n); }}
          onPage={(p) => { const n = new URLSearchParams(sp); n.set("page", String(p)); nav(n); window.scrollTo({ top: 0 }); }} />
      )}
      {saveOpen && <SaveViewDialog onClose={() => setSaveOpen(false)} onSaved={() => saved.refetch()} />}
    </div>
  );
}

function SaveViewDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const sp = useSearchParams();
  const { orgId, me } = useWorkspace();
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} size="sm" title="Save this view" footer={
      <>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button loading={busy} disabled={!name.trim()} onClick={async () => {
          setBusy(true);
          const { error } = await supabaseBrowser().from("saved_views").insert({ org_id: orgId, user_id: me.user_id, name: name.trim(), filters: savedFromParams(sp) });
          setBusy(false);
          if (error) return toast.error(errorMessage(error));
          toast.success("View saved");
          onSaved();
          onClose();
        }}>Save</Button>
      </>
    }>
      <Field label="Name" htmlFor="sv-name"><Input id="sv-name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
    </Modal>
  );
}

function FilterGroup({ title, k, options, sp, onToggle }: { title: string; k: string; options: Array<{ value: string; label: string }>; sp: URLSearchParams; onToggle: (key: string, value: string, on: boolean) => void }) {
  return (
    <fieldset className="mb-4">
      <legend className="mb-1 text-[13px] font-semibold">{title}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = sp.getAll(k).includes(o.value);
          return (
            <button key={o.value} type="button" aria-pressed={on} onClick={() => onToggle(k, o.value, !on)}
              className={cn("h-8 rounded-[4px] border px-2.5 text-[13px]", on ? "border-ink bg-ink text-paper" : "border-line hover:bg-wash")}>{o.label}</button>
          );
        })}
      </div>
    </fieldset>
  );
}

function FiltersButton({ count }: { count: number }) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { can, ws } = useWorkspace();
  const { stages, activeMembers, sources, locations } = useOrgData();
  const nav = (n: URLSearchParams) => router.replace(`${pathname}?${n.toString()}`, { scroll: false });
  const multi = (key: string, value: string, on: boolean) => {
    const cur = sp.getAll(key);
    nav(setParam(sp, key, on ? [...cur, value] : cur.filter((x) => x !== value)));
  };
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button size="sm" variant="outline" className="h-10" data-testid="filters-button"><SlidersHorizontal className="size-4" aria-hidden />Filters{count > 0 && <Badge tone="red" className="h-5 px-1.5">{count}</Badge>}</Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className="z-40 max-h-[75vh] w-[min(440px,calc(100vw-24px))] overflow-y-auto rounded-[6px] border border-line bg-paper p-4 shadow-xl">
          <FilterGroup sp={sp} onToggle={multi} title="Stage" k="stage" options={stages.map((s) => ({ value: s.id, label: s.label }))} />
          {can("leads.assign") && (
            <fieldset className="mb-4">
              <legend className="mb-1 text-[13px] font-semibold">Owner</legend>
              <Select aria-label="Owner" className="h-10" value={sp.get("owner") ?? ""} onChange={(e) => nav(setParam(sp, "owner", e.target.value || null))}>
                <option value="">Anyone</option>
                <option value="me">Me</option>
                <option value="unassigned">Unassigned</option>
                {activeMembers.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
              </Select>
            </fieldset>
          )}
          <FilterGroup sp={sp} onToggle={multi} title="Source" k="source" options={sources.map((s) => ({ value: s.id, label: s.name }))} />
          <FilterGroup sp={sp} onToggle={multi} title="Pocket (preferred location)" k="loc" options={locations.map((l) => ({ value: l.id, label: l.name }))} />
          <FilterGroup sp={sp} onToggle={multi} title="Property type" k="type" options={PROPERTY_TYPES.map((p) => ({ value: p.value, label: p.label }))} />
          <FilterGroup sp={sp} onToggle={multi} title="Consent" k="consent" options={Object.entries(CONSENT_STATUS).map(([value, label]) => ({ value, label }))} />
          <div className="mb-4 grid grid-cols-2 gap-3">
            <Field label="Budget from" htmlFor="f-bmin"><MoneyInput id="f-bmin" currency={ws.currency} value={Number(sp.get("bmin")) || null} onChange={(v) => nav(setParam(sp, "bmin", v ? String(v) : null))} /></Field>
            <Field label="Budget to" htmlFor="f-bmax"><MoneyInput id="f-bmax" currency={ws.currency} value={Number(sp.get("bmax")) || null} onChange={(v) => nav(setParam(sp, "bmax", v ? String(v) : null))} /></Field>
            <Field label="Created from" htmlFor="f-cf"><Input id="f-cf" type="date" value={sp.get("cfrom") ?? ""} onChange={(e) => nav(setParam(sp, "cfrom", e.target.value || null))} /></Field>
            <Field label="Created to" htmlFor="f-ct"><Input id="f-ct" type="date" value={sp.get("cto") ?? ""} onChange={(e) => nav(setParam(sp, "cto", e.target.value || null))} /></Field>
            <Field label="Last contact from" htmlFor="f-lf"><Input id="f-lf" type="date" value={sp.get("lfrom") ?? ""} onChange={(e) => nav(setParam(sp, "lfrom", e.target.value || null))} /></Field>
            <Field label="Last contact to" htmlFor="f-lt"><Input id="f-lt" type="date" value={sp.get("lto") ?? ""} onChange={(e) => nav(setParam(sp, "lto", e.target.value || null))} /></Field>
          </div>
          <Checkbox label="Hot only" checked={sp.get("hot") === "1"} onChange={(e) => nav(setParam(sp, "hot", e.target.checked ? "1" : null))} />
          <Field label="Next follow-up" htmlFor="f-fu">
            <Select id="f-fu" className="h-10" value={sp.get("followup") ?? ""} onChange={(e) => nav(setParam(sp, "followup", e.target.value || null))}>
              <option value="">Any</option><option value="1">Has a follow-up</option><option value="0">No follow-up</option>
            </Select>
          </Field>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function LeadsTable({ data, isLoading, error, refetch, filter, sort, desc, page, onSort, onPage }: {
  data?: { rows: LeadCard[]; total: number }; isLoading: boolean; error: unknown; refetch: () => void; filter: Record<string, unknown>;
  sort: string; desc: boolean; page: number; onSort: (c: string) => void; onPage: (p: number) => void;
}) {
  const { orgId, can, ws, readOnly } = useWorkspace();
  const { openCreate } = useLeadForm();
  const [selection, setSelection] = React.useState<RowSelectionState>({});
  const [visibility, setVisibility] = React.useState<VisibilityState>({});
  React.useEffect(() => {
    try { const v = localStorage.getItem(COLS_KEY); if (v) setVisibility(JSON.parse(v)); } catch { /* ignore */ }
  }, []);
  React.useEffect(() => { setSelection({}); }, [page, filter]);
  const bulk = can("leads.bulk") && !readOnly;
  const desktop = useIsDesktop();

  const columns = React.useMemo<ColumnDef<LeadCard>[]>(() => [
    ...(bulk ? [{
      id: "select", enableHiding: false,
      header: ({ table }) => <input type="checkbox" className="size-4 accent-[#0A0A0A]" aria-label="Select all on this page" checked={table.getIsAllPageRowsSelected()} onChange={table.getToggleAllPageRowsSelectedHandler()} />,
      cell: ({ row }) => <input type="checkbox" className="size-4 accent-[#0A0A0A]" aria-label={`Select ${row.original.name}`} checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />,
    } as ColumnDef<LeadCard>] : []),
    { id: "name", header: "Name", enableHiding: false, cell: ({ row: { original: l } }) => (
      <div className="min-w-[160px]"><Link href={`/app/leads/${l.id}`} className="font-semibold hover:underline">{l.name}</Link>{l.is_hot && <Flame className="ml-1 inline size-3.5 text-red" aria-label="Hot" />}
        <div className="tabular text-xs text-mute">{formatPhone(l.phone_e164)}</div></div>) },
    { id: "stage", header: "Stage", cell: ({ row: { original: l } }) => <StageChip label={l.stage_label} kind={l.stage_kind} stageKey={l.stage_key} /> },
    { id: "owner", header: "Owner", cell: ({ row: { original: l } }) => <span className="text-sm">{l.owner_name ?? <span className="text-mute">Unassigned</span>}</span> },
    { id: "budget", header: "Budget", cell: ({ row: { original: l } }) => <span className="tabular whitespace-nowrap text-sm">{l.budget_min || l.budget_max ? `${formatMoney(l.budget_min ?? l.budget_max, l.currency)}${l.budget_max && l.budget_min ? ` – ${formatMoney(l.budget_max, l.currency)}` : ""}` : "—"}</span> },
    { id: "type", header: "Requirement", cell: ({ row: { original: l } }) => <span className="text-sm">{[l.bhk ? `${l.bhk} BHK` : "", l.property_type ? propertyTypeLabel(l.property_type) : ""].filter(Boolean).join(" ") || "—"}</span> },
    { id: "source", header: "Source", cell: ({ row: { original: l } }) => <span className="text-sm">{l.source_name ?? "—"}</span> },
    { id: "last_contacted_at", header: "Last contact", cell: ({ row: { original: l } }) => <span className="whitespace-nowrap text-sm"><LastContact lead={l} /></span> },
    { id: "next_followup_at", header: "Next follow-up", cell: ({ row: { original: l } }) => <span className={cn("whitespace-nowrap text-sm", l.next_followup_at && new Date(l.next_followup_at) < new Date() && "font-semibold text-red")}>{l.next_followup_at ? formatDateTime(l.next_followup_at, ws.timezone) : "—"}</span> },
    { id: "consent", header: "Consent", cell: ({ row: { original: l } }) => <Badge tone={l.consent_status === "given" ? "green" : l.consent_status === "withdrawn" ? "red" : "muted"}>{l.consent_status === "given" ? "Given" : l.consent_status === "withdrawn" ? "Withdrawn" : "None"}</Badge> },
    { id: "created_at", header: "Created", cell: ({ row: { original: l } }) => <span className="whitespace-nowrap text-sm text-mute">{formatRelative(l.created_at)}</span> },
  ], [bulk, ws.timezone]);

  const table = useReactTable({
    data: data?.rows ?? [], columns, getRowId: (r) => r.id, getCoreRowModel: getCoreRowModel(),
    state: { rowSelection: selection, columnVisibility: visibility },
    onRowSelectionChange: setSelection,
    onColumnVisibilityChange: (u) => setVisibility((old) => { const n = typeof u === "function" ? u(old) : u; try { localStorage.setItem(COLS_KEY, JSON.stringify(n)); } catch { /* ignore */ } return n; }),
    manualPagination: true, manualSorting: true, enableRowSelection: bulk,
  });
  const selectedIds = Object.keys(selection).filter((k) => selection[k]);
  const sortable = new Set(["name", "last_contacted_at", "next_followup_at", "created_at", "budget", "stage"]);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE));

  if (isLoading) return <SkeletonRows rows={8} />;
  if (error && !data) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (!data || data.total === 0) {
    return <EmptyState title="No leads match" body="Try another view or clear the filters — or add your first lead." action={readOnly ? undefined : { label: "Add lead", onClick: () => openCreate() }} />;
  }

  return (
    <div>
      <div className="mb-2 hidden justify-end md:flex">
        <ColumnChooser table={table} />
        {can("leads.export") && <ExportButton filter={filter} total={data.total} orgId={orgId} />}
      </div>
      {/* desktop table */}
      {desktop && <div className="overflow-x-auto rounded-[6px] border border-line">
        <table className="w-full text-left" data-testid="leads-table">
          <thead className="border-b border-line bg-wash">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const id = h.column.id;
                  const isSorted = sort === id;
                  return (
                    <th key={h.id} scope="col" className="whitespace-nowrap px-3 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-mute"
                      aria-sort={isSorted ? (desc ? "descending" : "ascending") : undefined}>
                      {sortable.has(id) ? (
                        <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-ink" onClick={() => onSort(id)}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {isSorted && (desc ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />)}
                        </button>
                      ) : flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((r) => (
              <tr key={r.id} className={cn("border-b border-line-soft last:border-0 hover:bg-[#fafafa]", r.getIsSelected() && "bg-wash")}>
                {r.getVisibleCells().map((c) => <td key={c.id} className="px-3 py-2.5 align-middle">{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      {/* mobile cards */}
      {!desktop && <ul className="space-y-2" data-testid="leads-cards">
        {data.rows.map((l) => (
          <li key={l.id} className={cn("rounded-[6px] border border-line p-3", selection[l.id] && "border-ink")}>
            <div className="flex items-start gap-3">
              {bulk && <input type="checkbox" className="mt-1 size-5 accent-[#0A0A0A]" aria-label={`Select ${l.name}`} checked={!!selection[l.id]} onChange={(e) => setSelection((s) => ({ ...s, [l.id]: e.target.checked }))} />}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/app/leads/${l.id}`} className="font-semibold">{l.name}</Link>
                  {l.is_hot && <Flame className="size-3.5 text-red" aria-label="Hot" />}
                  <StageChip label={l.stage_label} kind={l.stage_kind} stageKey={l.stage_key} />
                </div>
                <p className="tabular mt-0.5 text-sm text-mute">{formatPhone(l.phone_e164)} · {l.owner_name ?? "Unassigned"}</p>
                <p className="text-xs text-mute"><LastContact lead={l} />{l.budget_max ? ` · ${formatMoney(l.budget_max, l.currency)}` : ""}</p>
              </div>
            </div>
            <ContactButtons lead={l} compact className="mt-3" />
          </li>
        ))}
      </ul>}
      <nav className="mt-4 flex items-center justify-between gap-2" aria-label="Pagination">
        <p className="text-sm text-mute">Page {page} of {pages} · {data.total.toLocaleString("en-IN")} leads</p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
        </div>
      </nav>
      {selectedIds.length > 0 && <BulkBar ids={selectedIds} onDone={() => { setSelection({}); refetch(); }} />}
    </div>
  );
}

function ColumnChooser({ table }: { table: ReturnType<typeof useReactTable<LeadCard>> }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild><Button size="sm" variant="ghost"><Columns3 className="size-4" aria-hidden />Columns</Button></Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="z-40 w-56 rounded-[6px] border border-line bg-paper p-2 shadow-xl">
          {table.getAllLeafColumns().filter((c) => c.getCanHide()).map((c) => (
            <Checkbox key={c.id} className="min-h-9 px-2 py-1" label={typeof c.columnDef.header === "string" ? c.columnDef.header : c.id} checked={c.getIsVisible()} onChange={c.getToggleVisibilityHandler()} />
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function ExportButton({ filter, total, orgId, ids }: { filter: Record<string, unknown>; total: number; orgId: string; ids?: string[] }) {
  const [busy, setBusy] = React.useState(false);
  return (
    <Button size="sm" variant="ghost" loading={busy} onClick={async () => {
      setBusy(true);
      try {
        const sb = supabaseBrowser();
        const { data, error } = await sb.rpc("search_leads", { p_org: orgId, p_f: filter, p_sort: "created_at", p_desc: true, p_limit: 5000, p_offset: 0 });
        if (error) throw error;
        let rows = (data as { rows: LeadCard[] }).rows;
        if (ids) rows = rows.filter((r) => ids.includes(r.id));
        const csv = toCsv(rows.map((r) => ({
          name: r.name, phone: r.phone_e164, stage: r.stage_label, owner: r.owner_name, source: r.source_name, hot: r.is_hot ? "yes" : "",
          property_type: r.property_type, bhk: r.bhk, budget_min_rupees: r.budget_min ? r.budget_min / 100 : "", budget_max_rupees: r.budget_max ? r.budget_max / 100 : "",
          consent: r.consent_status, last_contacted_at: r.last_contacted_at, next_followup_at: r.next_followup_at, created_at: r.created_at,
        })));
        await sb.rpc("log_export", { p_org: orgId, p_kind: "leads_csv", p_rows: rows.length });
        downloadFile(`connex-leads-${new Date().toISOString().slice(0, 10)}.csv`, csv);
        toast.success(`Exported ${rows.length} lead${rows.length === 1 ? "" : "s"}${total > 5000 && !ids ? " (first 5,000)" : ""}`);
      } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
    }}><Download className="size-4" aria-hidden />{ids ? "Export" : "Export CSV"}</Button>
  );
}

function BulkBar({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const { orgId, can } = useWorkspace();
  const { activeMembers, stages, reasons } = useOrgData();
  const qc = useQueryClient();
  const [action, setAction] = React.useState<null | "assign" | "stage" | "tag" | "delete">(null);
  const [value, setValue] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const stage = stages.find((s) => s.id === value);
  async function run(act: string, payload: Record<string, unknown>) {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc("bulk_update_leads", { p_org: orgId, p_ids: ids, p_action: act, p_value: payload });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success(`Updated ${data} lead${data === 1 ? "" : "s"}`);
    setAction(null); setValue(""); setReason("");
    void qc.invalidateQueries({ queryKey: ["leads", orgId] });
    void qc.invalidateQueries({ queryKey: ["today", orgId] });
    onDone();
  }
  return (
    <div className="safe-bottom fixed inset-x-0 bottom-16 z-30 border-t border-line bg-ink text-paper lg:bottom-0 lg:left-[232px]" role="region" aria-label="Bulk actions" data-testid="bulk-bar">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-2 px-4 py-3 md:px-6">
        <span className="mr-2 text-sm font-semibold">{ids.length} selected</span>
        <Button size="sm" variant="outline" className="border-paper/30 bg-transparent text-paper hover:bg-paper/10" onClick={() => setAction("assign")}>Assign</Button>
        <Button size="sm" variant="outline" className="border-paper/30 bg-transparent text-paper hover:bg-paper/10" onClick={() => setAction("stage")}>Change stage</Button>
        <Button size="sm" variant="outline" className="border-paper/30 bg-transparent text-paper hover:bg-paper/10" onClick={() => setAction("tag")}>Add tag</Button>
        {can("leads.export") && <span className="[&_button]:text-paper [&_button:hover]:bg-paper/10"><ExportButton filter={{}} total={ids.length} orgId={orgId} ids={ids} /></span>}
        <Button size="sm" variant="red" onClick={() => setAction("delete")}><Trash2 className="size-4" aria-hidden />Delete</Button>
        <Button size="sm" variant="ghost" className="ml-auto text-paper hover:bg-paper/10" onClick={onDone}>Clear</Button>
      </div>
      {action === "assign" && (
        <Modal open onOpenChange={(o) => !o && setAction(null)} size="sm" title={`Assign ${ids.length} leads`} footer={<><Button variant="outline" onClick={() => setAction(null)}>Cancel</Button><Button loading={busy} onClick={() => run("assign", { owner_id: value })}>Assign</Button></>}>
          <Field label="New owner" htmlFor="bk-owner"><Select id="bk-owner" value={value} onChange={(e) => setValue(e.target.value)}><option value="">Unassigned</option>{activeMembers.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}</Select></Field>
        </Modal>
      )}
      {action === "stage" && (
        <Modal open onOpenChange={(o) => !o && setAction(null)} size="sm" title={`Move ${ids.length} leads`} footer={<><Button variant="outline" onClick={() => setAction(null)}>Cancel</Button><Button loading={busy} disabled={!value || (stage?.kind === "lost" && !reason)} onClick={() => run("stage", { stage_id: value, lost_reason_id: reason || undefined })}>Move</Button></>}>
          <div className="space-y-3">
            <Field label="Stage" htmlFor="bk-stage" hint="Won needs closing details, so mark Won leads one at a time."><Select id="bk-stage" value={value} onChange={(e) => setValue(e.target.value)}><option value="">Choose…</option>{stages.filter((s) => s.kind !== "won").map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field>
            {stage?.kind === "lost" && <Field label="Lost reason" htmlFor="bk-reason" required><Select id="bk-reason" value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Choose…</option>{reasons.filter((r) => r.kind === "lost").map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select></Field>}
          </div>
        </Modal>
      )}
      {action === "tag" && (
        <Modal open onOpenChange={(o) => !o && setAction(null)} size="sm" title={`Tag ${ids.length} leads`} footer={<><Button variant="outline" onClick={() => setAction(null)}>Cancel</Button><Button loading={busy} disabled={!value.trim()} onClick={() => run("add_tag", { tag: value.trim() })}>Add tag</Button></>}>
          <Field label="Tag" htmlFor="bk-tag"><Input id="bk-tag" maxLength={30} value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        </Modal>
      )}
      <Confirm open={action === "delete"} onOpenChange={(o) => !o && setAction(null)} destructive loading={busy} title={`Delete ${ids.length} leads?`}
        description="They disappear from lists and reports. Their contact history is kept and an owner can ask Connex to restore them." confirmLabel="Delete" onConfirm={() => run("delete", {})} />
    </div>
  );
}
