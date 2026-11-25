"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Undo2, Upload } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  LEAD_FIELDS, MAX_BYTES, MAX_ROWS, autoValueMaps, distinctValues, markDbDuplicates, parseDelimited, prepareRows, suggestMapping, summarise, toCommitRows,
  type DupPolicy, type Mapping, type PreparedRow, type ValueMaps,
} from "@/lib/import";
import { formatDateTime, formatRelative } from "@/lib/time";
import { cn, downloadFile, errorMessage, toCsv } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/form";
import { Badge, Card, NoPermission, PageHeader } from "@/components/ui/misc";
import { Confirm } from "@/components/ui/dialog";
import { useOrgData, useWorkspace } from "../workspace";

type Step = 1 | 2 | 3 | 4;
const CHUNK = 500;

export function ImportWizard() {
  const { can, readOnly } = useWorkspace();
  if (!can("import.create")) return <NoPermission what="importing leads" />;
  if (readOnly) return <NoPermission what="importing while the workspace is read-only" />;
  return <Wizard />;
}

function Wizard() {
  const { orgId, me, ws } = useWorkspace();
  const org = useOrgData();
  const qc = useQueryClient();
  const sb = supabaseBrowser();
  const [step, setStep] = React.useState<Step>(1);
  const [fileName, setFileName] = React.useState<string>("");
  const [headers, setHeaders] = React.useState<string[]>([]);
  const [rows, setRows] = React.useState<unknown[][]>([]);
  const [paste, setPaste] = React.useState("");
  const [mapping, setMapping] = React.useState<Mapping>({});
  const [maps, setMaps] = React.useState<ValueMaps>({ source: {}, stage: {}, location: {} });
  const [prepared, setPrepared] = React.useState<PreparedRow[] | null>(null);
  const [policy, setPolicy] = React.useState<{ db: DupPolicy; file: "skip" | "create" }>({ db: "skip", file: "skip" });
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [result, setResult] = React.useState<null | { importId: string; created: number; merged: number; skipped: number; failed: number; invalid: number }>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const mapKey = `cx_import_mapping:${orgId}:${headers.join("|").toLowerCase()}`;

  function loadTable(table: unknown[][], name: string) {
    const clean = table.filter((r) => r.some((c) => String(c ?? "").trim() !== ""));
    if (clean.length < 2) return setErr("The file needs a header row and at least one data row.");
    const hdr = clean[0].map((h) => String(h ?? "").trim());
    const body = clean.slice(1);
    if (body.length > MAX_ROWS) return setErr(`That's ${body.length.toLocaleString("en-IN")} rows — the limit is ${MAX_ROWS.toLocaleString("en-IN")} per import. Split the file and import in parts.`);
    setErr(null);
    setFileName(name);
    setHeaders(hdr);
    setRows(body);
    let m = suggestMapping(hdr);
    try {
      const saved = localStorage.getItem(`cx_import_mapping:${orgId}:${hdr.join("|").toLowerCase()}`);
      if (saved) m = JSON.parse(saved);
    } catch { /* ignore */ }
    setMapping(m);
    setMaps(autoValueMaps(body, m, refData()));
  }

  function refData() {
    return { sources: org.sources, stages: org.stages, members: org.activeMembers, locations: org.locations };
  }

  async function onFile(f: File) {
    setErr(null);
    if (f.size > MAX_BYTES) return setErr("Files must be 10 MB or smaller.");
    const ext = f.name.toLowerCase().split(".").pop();
    try {
      if (ext === "csv" || ext === "txt" || ext === "tsv") {
        loadTable(parseDelimited(await f.text()), f.name);
      } else if (ext === "xlsx") {
        const { readSheet } = await import("read-excel-file/browser");
        const data = await readSheet(f);
        loadTable(data.map((r) => r.map((c) => (c instanceof Date ? c.toISOString() : c))), f.name);
      } else {
        setErr("Upload a .csv or .xlsx file (or paste from Google Sheets below).");
      }
    } catch (e) {
      setErr(`Couldn't read that file: ${errorMessage(e)}`);
    }
  }

  async function validate() {
    if (mapping.name === undefined || mapping.phone === undefined) return setErr("Map at least the Name and Phone columns.");
    setErr(null);
    setBusy(true);
    try {
      try { localStorage.setItem(mapKey, JSON.stringify(mapping)); } catch { /* ignore */ }
      const prep = prepareRows(rows, headers, mapping, maps, refData(), { defaultOwnerId: me.user_id, defaultCountry: ws.country === "IN" ? "IN" : ws.country });
      const phones = [...new Set(prep.map((r) => r.phone_e164).filter(Boolean))] as string[];
      const existing: Array<{ id: string; name: string; phone_e164: string }> = [];
      for (let i = 0; i < phones.length; i += 300) {
        const { data, error } = await sb.from("leads").select("id,name,phone_e164").eq("org_id", orgId).is("deleted_at", null).is("duplicate_of", null).in("phone_e164", phones.slice(i, i + 300));
        if (error) throw error;
        existing.push(...(data ?? []));
      }
      setPrepared(markDbDuplicates(prep, existing));
      setStep(3);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!prepared) return;
    setBusy(true);
    setProgress(0);
    setErr(null);
    try {
      const sum = summarise(prepared, policy);
      const [imp] = (await sb.from("imports").insert({ org_id: orgId, created_by: me.user_id, filename: fileName, mapping, stats: { total: prepared.length, invalid: sum.invalid } }).select("id")).data ?? [];
      if (!imp) throw new Error("Couldn't start the import");
      const payload = toCommitRows(prepared, policy);
      const totals = { created: 0, merged: 0, skipped: 0, failed: 0 };
      for (let i = 0; i < payload.length; i += CHUNK) {
        const { data, error } = await sb.rpc("commit_import", { p_import_id: imp.id, p_rows: payload.slice(i, i + CHUNK) });
        if (error) throw error;
        const r = data as typeof totals;
        totals.created += r.created; totals.merged += r.merged; totals.skipped += r.skipped; totals.failed += r.failed;
        setProgress(Math.round(((i + CHUNK) / Math.max(payload.length, 1)) * 100));
      }
      await sb.rpc("finish_import", { p_import_id: imp.id, p_extra: { invalid: sum.invalid } });
      setProgress(100);
      setResult({ importId: imp.id, ...totals, invalid: sum.invalid });
      setStep(4);
      toast.success(`Imported ${totals.created} lead${totals.created === 1 ? "" : "s"}`);
      void qc.invalidateQueries({ queryKey: ["leads", orgId] });
      void qc.invalidateQueries({ queryKey: ["today", orgId] });
      void qc.invalidateQueries({ queryKey: ["imports", orgId] });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function downloadErrors(importId?: string) {
    const invalid = (prepared ?? []).filter((r) => r.errors.length).map((r) => ({ row: r.row_number, error: r.errors.join("; "), ...r.raw }));
    let server: Array<Record<string, unknown>> = [];
    if (importId) {
      const { data } = await sb.from("import_rows").select("row_number,error,raw").eq("import_id", importId).order("row_number");
      server = ((data ?? []) as Array<{ row_number: number; error: string; raw: unknown }>).map((r) => ({ row: r.row_number, error: r.error, ...(r.raw as Record<string, unknown>) }));
    }
    const all = [...invalid, ...server];
    if (!all.length) return toast.message("No errors to download");
    downloadFile(`import-errors-${fileName.replace(/\.\w+$/, "")}.csv`, toCsv(all, ["row", "error", ...headers]));
  }

  const sum = prepared ? summarise(prepared, policy) : null;
  const unknownSources = distinctValues(rows, mapping.source).filter((v) => maps.source[v.toLowerCase()] === undefined);
  const unknownStages = distinctValues(rows, mapping.stage).filter((v) => maps.stage[v.toLowerCase()] === undefined);
  const unknownLocs = distinctValues(rows, mapping.location).filter((v) => maps.location[v.toLowerCase()] === undefined);

  return (
    <div>
      <PageHeader eyebrow="Leads" title="Import leads" sub="CSV, Excel (.xlsx) or paste from Google Sheets. Up to 5,000 rows and 10 MB per import." />
      <ol className="mb-6 grid grid-cols-4 gap-2 text-xs font-semibold" aria-label="Import steps">
        {["Upload", "Map columns", "Check & dedupe", "Done"].map((s, i) => (
          <li key={s} aria-current={step === i + 1 ? "step" : undefined} className={cn("border-t-2 pt-2", step > i ? "border-ink text-ink" : step === i + 1 ? "border-red text-ink" : "border-line text-mute")}>{i + 1}. {s}</li>
        ))}
      </ol>
      {err && <p role="alert" className="mb-4 rounded-[5px] border border-red/40 bg-[#fff6f5] p-3 text-sm font-medium text-red">{err}</p>}

      {step === 1 && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 rounded-[6px] border-2 border-dashed border-line p-6 text-center hover:bg-wash"
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void onFile(f); }}>
              <Upload className="size-6" aria-hidden />
              <span className="font-semibold">Choose a .csv or .xlsx file</span>
              <span className="text-sm text-mute">or drag it here</span>
              <input type="file" accept=".csv,.xlsx,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" data-testid="import-file"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
            </label>
          </Card>
          <Card className="p-5">
            <Field label="…or paste from Google Sheets / Excel" htmlFor="imp-paste" hint="Copy the cells including the header row and paste here.">
              <Textarea id="imp-paste" rows={7} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Name\tPhone\tSource\nAsha Kulkarni\t98765 43210\t99acres"} />
            </Field>
            <Button className="mt-3" variant="outline" disabled={!paste.trim()} onClick={() => loadTable(parseDelimited(paste), "pasted-sheet")}>Use pasted data</Button>
          </Card>
          {rows.length > 0 && (
            <div className="lg:col-span-2">
              <p className="mb-2 flex items-center gap-2 text-sm"><FileSpreadsheet className="size-4" aria-hidden /><strong>{fileName}</strong> · {rows.length.toLocaleString("en-IN")} rows · preview of first 20</p>
              <Preview headers={headers} rows={rows.slice(0, 20)} />
              <Button className="mt-4" onClick={() => setStep(2)} data-testid="import-next-1">Next: map columns</Button>
            </div>
          )}
          <RecentImports />
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Which column holds what?</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {LEAD_FIELDS.map((f) => (
                <Field key={f.key} label={f.label} htmlFor={`map-${f.key}`} required={"required" in f && f.required}>
                  <Select id={`map-${f.key}`} value={mapping[f.key] ?? ""} onChange={(e) => {
                    const v = e.target.value === "" ? undefined : Number(e.target.value);
                    const next = { ...mapping, [f.key]: v };
                    setMapping(next);
                    setMaps(autoValueMaps(rows, next, refData()));
                  }}>
                    <option value="">— not in file —</option>
                    {headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </Select>
                </Field>
              ))}
            </div>
          </Card>
          {(unknownSources.length > 0 || unknownStages.length > 0 || unknownLocs.length > 0) && (
            <Card className="p-5">
              <h2 className="mb-1 font-semibold">Values we don&apos;t recognise</h2>
              <p className="mb-4 text-sm text-mute">Map each to an existing value, or create it.</p>
              <div className="grid gap-4 md:grid-cols-3">
                <ValueMapper title="Sources" values={unknownSources} options={org.sources.map((s) => ({ id: s.id, label: s.name }))}
                  allowCreate onCreate={async (v) => { const { data, error } = await sb.from("lead_sources").insert({ org_id: orgId, name: v }).select("id").single(); if (error) { toast.error(errorMessage(error)); return null; } await org.refetch(); return data.id as string; }}
                  onMap={(v, id) => setMaps((m) => ({ ...m, source: { ...m.source, [v.toLowerCase()]: id } }))} canCreate={org.sources.length > 0 && ws.role === "owner"} />
                <ValueMapper title="Stages" values={unknownStages} options={org.stages.filter((s) => s.kind !== "won").map((s) => ({ id: s.id, label: s.label }))}
                  onMap={(v, id) => setMaps((m) => ({ ...m, stage: { ...m.stage, [v.toLowerCase()]: id } }))} />
                <ValueMapper title="Locations" values={unknownLocs} options={org.locations.map((l) => ({ id: l.id, label: l.name }))} allowCreate canCreate
                  onCreate={async (v) => { const { data, error } = await sb.from("locations").insert({ org_id: orgId, name: v, city: ws.city }).select("id").single(); if (error) { toast.error(errorMessage(error)); return null; } await org.refetch(); return data.id as string; }}
                  onMap={(v, id) => setMaps((m) => ({ ...m, location: { ...m.location, [v.toLowerCase()]: id } }))} />
              </div>
            </Card>
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep(1)}>Back</Button>
            <Button loading={busy} onClick={validate} data-testid="import-next-2">Next: check rows</Button>
          </div>
        </div>
      )}

      {step === 3 && sum && prepared && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Rows in file" value={sum.total} />
            <Stat label="Can't import" value={sum.invalid} tone={sum.invalid ? "red" : undefined} />
            <Stat label="Already in Connex" value={sum.dbDup} />
            <Stat label="Repeated in file" value={sum.fileDup} />
          </div>
          <Card className="space-y-4 p-5">
            <h2 className="font-semibold">Duplicates</h2>
            <Field label={`${sum.dbDup} row(s) match a lead already in Connex (same phone)`} htmlFor="pol-db">
              <Select id="pol-db" value={policy.db} onChange={(e) => setPolicy((p) => ({ ...p, db: e.target.value as DupPolicy }))}>
                <option value="skip">Skip them</option>
                <option value="merge">Merge — fill empty fields on the existing lead</option>
                <option value="create">Create anyway (marked as duplicates)</option>
              </Select>
            </Field>
            <Field label={`${sum.fileDup} row(s) repeat a phone number earlier in this file`} htmlFor="pol-file">
              <Select id="pol-file" value={policy.file} onChange={(e) => setPolicy((p) => ({ ...p, file: e.target.value as "skip" | "create" }))}>
                <option value="skip">Keep the first, skip repeats</option>
                <option value="create">Import all (repeats will fail and appear in the error file)</option>
              </Select>
            </Field>
          </Card>
          <Issues rows={prepared} />
          <Card className="p-5" data-testid="import-summary">
            <h2 className="font-semibold">Summary</h2>
            <p className="mt-2 text-sm"><strong>{sum.toCreate}</strong> new leads · <strong>{sum.toMerge}</strong> merged · <strong>{sum.toSkip}</strong> skipped · <strong>{sum.invalid}</strong> can&apos;t be imported (download the error file to fix them){sum.warnings ? ` · ${sum.warnings} with warnings` : ""}</p>
            {busy && (
              <div className="mt-4" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Import progress">
                <div className="h-2 overflow-hidden rounded bg-wash"><div className="h-full bg-red transition-all" style={{ width: `${Math.min(progress, 100)}%` }} /></div>
                <p className="mt-1 text-xs text-mute">{Math.min(progress, 100)}% — keep this tab open</p>
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setStep(2)} disabled={busy}>Back</Button>
              {sum.invalid > 0 && <Button variant="ghost" onClick={() => downloadErrors()}>Download error rows</Button>}
              <Button loading={busy} disabled={sum.toCreate + sum.toMerge === 0} onClick={commit} data-testid="import-commit">Import {sum.toCreate + sum.toMerge} leads</Button>
            </div>
          </Card>
        </div>
      )}

      {step === 4 && result && (
        <Card className="p-6" data-testid="import-done">
          <CheckCircle2 className="size-8 text-green" aria-hidden />
          <h2 className="mt-3 text-xl font-semibold">Import finished</h2>
          <p className="mt-2 text-sm">{result.created} created · {result.merged} merged · {result.skipped} skipped · {result.failed + result.invalid} not imported</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild><Link href={`/app/leads?import=${result.importId}`}>View leads</Link></Button>
            {result.failed + result.invalid > 0 && <Button variant="outline" onClick={() => downloadErrors(result.importId)}>Download error CSV</Button>}
            <UndoButton importId={result.importId} onDone={() => { setResult(null); setStep(1); }} />
          </div>
          <p className="mt-3 text-xs text-mute">You can undo this import for 24 hours. Undo removes only the leads this import created.</p>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "red" }) {
  return (
    <div className="rounded-[6px] bg-ink p-4 text-paper">
      <p className="text-xs uppercase tracking-wide text-paper/60">{label}</p>
      <p className={cn("tabular mt-1 text-2xl font-semibold", tone === "red" && "text-[#ff4d47]")}>{value.toLocaleString("en-IN")}</p>
    </div>
  );
}

function Preview({ headers, rows }: { headers: string[]; rows: unknown[][] }) {
  return (
    <div className="max-h-80 overflow-auto rounded-[6px] border border-line">
      <table className="w-full text-left text-xs">
        <thead className="sticky top-0 bg-wash"><tr>{headers.map((h, i) => <th key={i} scope="col" className="whitespace-nowrap px-2 py-1.5 font-semibold">{h || `Column ${i + 1}`}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line-soft">{headers.map((_, j) => <td key={j} className="whitespace-nowrap px-2 py-1">{String(r[j] ?? "")}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function ValueMapper({ title, values, options, onMap, allowCreate, canCreate, onCreate }: {
  title: string; values: string[]; options: Array<{ id: string; label: string }>; onMap: (v: string, id: string) => void;
  allowCreate?: boolean; canCreate?: boolean; onCreate?: (v: string) => Promise<string | null>;
}) {
  if (!values.length) return null;
  return (
    <div>
      <p className="mb-2 text-sm font-semibold">{title}</p>
      <ul className="space-y-2">
        {values.slice(0, 30).map((v) => (
          <li key={v} className="flex items-center gap-2">
            <span className="w-32 shrink-0 truncate text-sm" title={v}>“{v}”</span>
            <Select aria-label={`Map ${title} value ${v}`} className="h-9 text-sm" defaultValue="" onChange={async (e) => {
              if (e.target.value === "__create" && onCreate) { const id = await onCreate(v); if (id) onMap(v, id); }
              else if (e.target.value === "__blank") onMap(v, "");
              else if (e.target.value) onMap(v, e.target.value);
            }}>
              <option value="">Choose…</option>
              <option value="__blank">Leave blank</option>
              {allowCreate && canCreate && <option value="__create">Create “{v}”</option>}
              {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </Select>
          </li>
        ))}
      </ul>
      {values.length > 30 && <p className="mt-1 text-xs text-mute">+{values.length - 30} more (left blank)</p>}
    </div>
  );
}

function Issues({ rows }: { rows: PreparedRow[] }) {
  const bad = rows.filter((r) => r.errors.length || r.warnings.length).slice(0, 50);
  if (!bad.length) return <p className="flex items-center gap-2 text-sm text-green"><CheckCircle2 className="size-4" aria-hidden />Every row looks good.</p>;
  return (
    <Card className="p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-red" aria-hidden />Rows to check <span className="text-sm font-normal text-mute">(first 50)</span></h2>
      <ul className="max-h-72 space-y-1 overflow-y-auto text-sm">
        {bad.map((r) => (
          <li key={r.row_number}><span className="tabular text-mute">Row {r.row_number}:</span>{" "}
            {r.errors.map((e) => <Badge key={e} tone="red" className="mr-1">{e}</Badge>)}
            {r.warnings.map((w) => <span key={w} className="mr-2 text-amber">{w}</span>)}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function UndoButton({ importId, onDone }: { importId: string; onDone?: () => void }) {
  const { orgId } = useWorkspace();
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}><Undo2 className="size-4" aria-hidden />Undo import</Button>
      <Confirm open={open} onOpenChange={setOpen} destructive loading={busy} title="Undo this import?" description="Removes the leads this import created. Leads that were merged keep their merged details." confirmLabel="Undo import"
        onConfirm={async () => {
          setBusy(true);
          const { data, error } = await supabaseBrowser().rpc("undo_import", { p_import_id: importId });
          setBusy(false);
          if (error) return toast.error(errorMessage(error));
          toast.success(`Removed ${data} imported lead${data === 1 ? "" : "s"}`);
          setOpen(false);
          void qc.invalidateQueries({ queryKey: ["leads", orgId] });
          void qc.invalidateQueries({ queryKey: ["imports", orgId] });
          onDone?.();
        }} />
    </>
  );
}

function RecentImports() {
  const { orgId, ws } = useWorkspace();
  const q = useQuery({
    queryKey: ["imports", orgId],
    queryFn: async () => {
      const { data, error } = await supabaseBrowser().from("imports").select("id,filename,stats,status,created_at,undone_at,kind").eq("org_id", orgId).order("created_at", { ascending: false }).limit(10);
      if (error) throw error;
      return data as Array<{ id: string; filename: string | null; stats: Record<string, number>; status: string; created_at: string; undone_at: string | null; kind: string }>;
    },
  });
  const [now] = React.useState(() => Date.now());
  if (!q.data?.length) return null;
  return (
    <Card className="p-5 lg:col-span-2">
      <h2 className="mb-3 font-semibold">Recent imports</h2>
      <ul className="divide-y divide-line-soft text-sm">
        {q.data.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span><strong>{i.filename ?? "Import"}</strong> · {i.kind} · {formatDateTime(i.created_at, ws.timezone)} ({formatRelative(i.created_at)})</span>
            <span className="flex items-center gap-2">
              <span className="text-mute">{i.stats.created ?? 0} created · {i.stats.merged ?? 0} merged · {(i.stats.failed ?? 0) + (i.stats.invalid ?? 0)} errors</span>
              {i.undone_at ? <Badge tone="muted">Undone</Badge> : i.status === "done" && now - new Date(i.created_at).getTime() < 86400e3 ? <UndoButton importId={i.id} /> : null}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
