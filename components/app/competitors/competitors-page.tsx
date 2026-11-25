"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as DM from "@radix-ui/react-dropdown-menu";
import { ArrowDownRight, ArrowUpRight, BadgeCheck, Download, Minus, MoreHorizontal, Plus, Star, Upload } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatMoney, pricePerSqft, parseMoneyInput } from "@/lib/money";
import { ageInDays, formatCalendarDate, formatDate, freshness, todayYmd, parseDateCellSafe } from "./time-helpers";
import { BHK, PROPERTY_TYPES, SOURCE_TYPES, bhkLabel, propertyTypeLabel, sourceTypeLabel } from "@/lib/labels";
import { parseDelimited, parsePropertyType, parseBhk, MAX_BYTES } from "@/lib/import";
import { MIN_BAND_N } from "@/lib/stats";
import { cn, downloadFile, errorMessage, toCsv } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea, Toggle } from "@/components/ui/form";
import { MoneyInput } from "@/components/ui/inputs";
import { Badge, Card, EmptyState, ErrorState, PageHeader, SkeletonRows, Tabs } from "@/components/ui/misc";
import { Confirm, Modal } from "@/components/ui/dialog";
import { useIsDesktop } from "@/lib/use-media";
import { useOrgData, useWorkspace } from "../workspace";
import { RivalFormModal, portalManualAvailable, type Agency, type RivalRow } from "./rival-form";

type TabKey = "board" | "agencies" | "bands" | "import";
const sb = () => supabaseBrowser();

function useAgencies() {
  const { orgId } = useWorkspace();
  return useQuery({
    queryKey: ["rivals", orgId, "agencies"],
    queryFn: async () => {
      const { data, error } = await sb().from("agencies").select("id,name,city,notes,watched").eq("org_id", orgId).is("deleted_at", null).order("name");
      if (error) throw error;
      return data as Agency[];
    },
  });
}

export function CompetitorsPage() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { can, readOnly } = useWorkspace();
  const tab = (sp.get("tab") as TabKey) || "board";
  const agencies = useAgencies();
  const [adding, setAdding] = React.useState(false);
  const setTab = (t: TabKey) => { const n = new URLSearchParams(sp); n.set("tab", t); router.replace(`${pathname}?${n}`, { scroll: false }); };
  return (
    <div>
      <PageHeader title="Competitors" sub="Rival agencies' asking prices by pocket — dated, sourced, and honest about how fresh they are."
        actions={!readOnly && can("rivals.create") && <Button onClick={() => setAdding(true)} data-testid="add-rival"><Plus className="size-4" aria-hidden />Add listing</Button>} />
      <Tabs className="mb-5" value={tab} onChange={setTab} items={[
        { value: "board", label: "Board" }, { value: "agencies", label: "Agencies" }, { value: "bands", label: "Price bands" },
        ...(can("rivals.create") && !readOnly ? [{ value: "import" as TabKey, label: "Bulk import" }] : []),
      ]} />
      {tab === "board" && <Board agencies={agencies.data ?? []} />}
      {tab === "agencies" && <Agencies agencies={agencies.data ?? []} loading={agencies.isLoading} refetch={() => agencies.refetch()} />}
      {tab === "bands" && <Bands />}
      {tab === "import" && <RivalImport />}
      {adding && <RivalFormModal agencies={agencies.data ?? []} onClose={() => setAdding(false)} onSaved={() => agencies.refetch()} />}
    </div>
  );
}

// ---------------------------------------------------------------- Board
function Board({ agencies }: { agencies: Agency[] }) {
  const { orgId, ws, can, readOnly } = useWorkspace();
  const { locations, memberName } = useOrgData();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const desktop = useIsDesktop();
  const [f, setF] = React.useState({
    agency: sp.get("agency") ?? "", type: "", bhk: "", loc: "", fresh: "", source: "", min: null as number | null, max: null as number | null,
  });
  const [appliedLoc, setAppliedLoc] = React.useState(false);
  if (!appliedLoc && locations.length) {
    setAppliedLoc(true);
    const l = locations.find((x) => x.name === sp.get("loc"));
    if (l && !f.loc) setF((s) => ({ ...s, loc: l.id }));
  }
  const [limit, setLimit] = React.useState(200);
  const [edit, setEdit] = React.useState<RivalRow | null>(null);
  const [remove, setRemove] = React.useState<RivalRow | null>(null);
  const [reason, setReason] = React.useState("");
  const today = todayYmd(ws.timezone);
  const q = useQuery({
    queryKey: ["rivals", orgId, "board", f, limit],
    placeholderData: (p) => p,
    queryFn: async () => {
      let query = sb().from("rival_listings").select("id,agency_id,property_type,bhk,area_sqft,location_id,price,currency,observed_at,source_type,source_note,status,verified_at,verified_by,created_by,created_at,updated_at,agencies(name),locations(name)", { count: "exact" })
        .eq("org_id", orgId).is("deleted_at", null).order("observed_at", { ascending: false }).order("created_at", { ascending: false }).limit(limit);
      if (f.agency) query = query.eq("agency_id", f.agency);
      if (f.type) query = query.eq("property_type", f.type);
      if (f.bhk) query = query.eq("bhk", f.bhk);
      if (f.loc) query = query.eq("location_id", f.loc);
      if (f.source) query = query.eq("source_type", f.source);
      if (f.min) query = query.gte("price", f.min);
      if (f.max) query = query.lte("price", f.max);
      const d = (n: number) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);
      if (f.fresh === "fresh") query = query.gte("observed_at", d(7));
      if (f.fresh === "aging") query = query.lt("observed_at", d(7)).gte("observed_at", d(30));
      if (f.fresh === "stale") query = query.lt("observed_at", d(30));
      const { data, error, count } = await query;
      if (error) throw error;
      return { rows: data as unknown as RivalRow[], count: count ?? 0 };
    },
  });
  const stamp = useQuery({
    queryKey: ["rivals", orgId, "stamp"],
    queryFn: async () => {
      const [last, total, verified] = await Promise.all([
        sb().from("rival_listings").select("created_at").eq("org_id", orgId).is("deleted_at", null).order("created_at", { ascending: false }).limit(1),
        sb().from("rival_listings").select("id", { count: "exact", head: true }).eq("org_id", orgId).is("deleted_at", null),
        sb().from("rival_listings").select("id", { count: "exact", head: true }).eq("org_id", orgId).is("deleted_at", null).not("verified_at", "is", null),
      ]);
      return { last: last.data?.[0]?.created_at as string | undefined, total: total.count ?? 0, verified: verified.count ?? 0 };
    },
  });
  async function act(r: RivalRow, patch: Record<string, unknown>, msg: string) {
    const { error } = await sb().from("rival_listings").update(patch).eq("id", r.id);
    if (error) return toast.error(errorMessage(error));
    toast.success(msg);
    void qc.invalidateQueries({ queryKey: ["rivals", orgId] });
  }
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  return (
    <div>
      <p className="mb-3 text-sm text-mute" data-testid="rival-stamp">
        Last updated {stamp.data?.last ? formatDate(stamp.data.last, ws.timezone) : "—"} · {stamp.data?.total ?? 0} entries · {stamp.data?.verified ?? 0} verified
      </p>
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-8">
        <Select aria-label="Agency" className="h-10 text-sm" value={f.agency} onChange={(e) => set("agency", e.target.value)}><option value="">All agencies</option>{agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Select aria-label="Property type" className="h-10 text-sm" value={f.type} onChange={(e) => set("type", e.target.value)}><option value="">All types</option>{PROPERTY_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>
        <Select aria-label="BHK" className="h-10 text-sm" value={f.bhk} onChange={(e) => set("bhk", e.target.value)}><option value="">Any BHK</option>{BHK.map((b) => <option key={b} value={b}>{b} BHK</option>)}</Select>
        <Select aria-label="Pocket" className="h-10 text-sm" value={f.loc} onChange={(e) => set("loc", e.target.value)}><option value="">All pockets</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
        <Select aria-label="Freshness" className="h-10 text-sm" value={f.fresh} onChange={(e) => set("fresh", e.target.value)}><option value="">Any age</option><option value="fresh">≤ 7 days</option><option value="aging">8–30 days</option><option value="stale">Older than 30 days</option></Select>
        <Select aria-label="Source type" className="h-10 text-sm" value={f.source} onChange={(e) => set("source", e.target.value)}><option value="">Any source</option>{SOURCE_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
        <MoneyInput ariaLabel="Minimum price" placeholder="Min price" value={f.min} currency={ws.currency} onChange={(v) => set("min", v)} />
        <MoneyInput ariaLabel="Maximum price" placeholder="Max price" value={f.max} currency={ws.currency} onChange={(v) => set("max", v)} />
      </div>
      {q.isLoading && <SkeletonRows rows={6} />}
      {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />}
      {q.data && q.data.rows.length === 0 && <EmptyState title="No rival listings yet" body="Add what you see on hoardings, in brokers' WhatsApp circulars, or what buyers tell you." />}
      {q.data && q.data.rows.length > 0 && (
        desktop ? (
          <div className="overflow-x-auto rounded-[6px] border border-line">
            <table className="w-full text-left text-sm" data-testid="rival-table">
              <thead className="border-b border-line bg-wash text-[12px] uppercase tracking-wide text-mute">
                <tr>{["Agency", "Type", "Pocket", "Price", "Per sq ft", "Date seen", "Source", "Added by", ""].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody>
                {q.data.rows.map((r) => {
                  const fr = freshness(r.observed_at, new Date(), ws.timezone);
                  const ppsf = pricePerSqft(r.price, r.area_sqft);
                  return (
                    <tr key={r.id} className={cn("border-b border-line-soft last:border-0", fr === "stale" && "text-mute-2", r.status !== "active" && "opacity-70")} data-freshness={fr}>
                      <td className="px-3 py-2.5 font-semibold">{r.agencies?.name}{r.verified_at && <BadgeCheck className="ml-1 inline size-4 text-green" aria-label="Verified" />}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">{[bhkLabel(r.bhk), propertyTypeLabel(r.property_type)].filter(Boolean).join(" ")}{r.area_sqft ? <span className="text-mute"> · {r.area_sqft} sq ft</span> : null}</td>
                      <td className="px-3 py-2.5">{r.locations?.name}</td>
                      <td className="tabular whitespace-nowrap px-3 py-2.5 font-semibold">{formatMoney(r.price, r.currency)}{r.status !== "active" && <Badge tone="muted" className="ml-1 capitalize">{r.status}</Badge>}</td>
                      <td className="tabular px-3 py-2.5">{ppsf ? formatMoney(ppsf, r.currency) : "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className={cn(fr === "aging" && "font-semibold text-amber")}>{formatCalendarDate(r.observed_at)}</span>
                        <span className={cn("ml-1 text-xs", fr === "fresh" ? "text-mute" : fr === "aging" ? "text-amber" : "text-mute-2")}>({ageInDays(r.observed_at, new Date(), ws.timezone)} d)</span>
                      </td>
                      <td className="px-3 py-2.5"><span className="whitespace-nowrap">{sourceTypeLabel(r.source_type)}</span>{r.source_note && <span className="block max-w-[220px] truncate text-xs text-mute" title={r.source_note}>{r.source_note}</span>}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-mute">{memberName(r.created_by)}</td>
                      <td className="px-3 py-2.5"><RowMenu r={r} canEdit={can("rivals.update") && !readOnly} onEdit={() => setEdit(r)} onRemove={() => setRemove(r)} onAct={act} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="space-y-2" data-testid="rival-cards">
            {q.data.rows.map((r) => {
              const fr = freshness(r.observed_at, new Date(), ws.timezone);
              return (
                <li key={r.id} className={cn("rounded-[6px] border border-line p-3", fr === "stale" && "text-mute-2")} data-freshness={fr}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{r.agencies?.name}{r.verified_at && <BadgeCheck className="ml-1 inline size-4 text-green" aria-label="Verified" />}</p>
                      <p className="text-sm">{[bhkLabel(r.bhk), propertyTypeLabel(r.property_type)].filter(Boolean).join(" ")} · {r.locations?.name}</p>
                    </div>
                    <p className="tabular text-right font-semibold">{formatMoney(r.price, r.currency)}</p>
                  </div>
                  <p className={cn("mt-1 text-xs", fr === "aging" ? "text-amber" : "text-mute")}>Seen {formatCalendarDate(r.observed_at)} ({ageInDays(r.observed_at, new Date(), ws.timezone)} d) · {sourceTypeLabel(r.source_type)}</p>
                  <div className="mt-2 flex justify-end"><RowMenu r={r} canEdit={can("rivals.update") && !readOnly} onEdit={() => setEdit(r)} onRemove={() => setRemove(r)} onAct={act} /></div>
                </li>
              );
            })}
          </ul>
        )
      )}
      {q.data && q.data.count > q.data.rows.length && <Button variant="outline" className="mt-3" onClick={() => setLimit((l) => l + 200)}>Show more ({q.data.count - q.data.rows.length} more)</Button>}
      <p className="mt-4 text-xs text-mute">Grey rows were seen more than 30 days ago and are left out of price bands and quotes unless you include them. Amber = 8–30 days. Today is {formatCalendarDate(today)}.</p>
      {edit && <RivalFormModal agencies={agencies} edit={edit} onClose={() => setEdit(null)} onSaved={() => undefined} />}
      <Confirm open={!!remove} onOpenChange={(o) => !o && setRemove(null)} destructive title="Remove this listing?" confirmLabel="Remove"
        description="It disappears from the board, bands and quotes. Use this for takedown requests (we promise removal within 72 hours) or mistakes."
        onConfirm={async () => { if (remove) await act(remove, { deleted_at: new Date().toISOString(), removed_reason: reason || "removed by manager" }, "Listing removed"); setRemove(null); setReason(""); }}>
        <Field label="Reason (optional)" htmlFor="rm-reason"><Input id="rm-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Takedown request from agency" /></Field>
      </Confirm>
    </div>
  );
}

function RowMenu({ r, canEdit, onEdit, onRemove, onAct }: { r: RivalRow; canEdit: boolean; onEdit: () => void; onRemove: () => void; onAct: (r: RivalRow, p: Record<string, unknown>, m: string) => void }) {
  const { me } = useWorkspace();
  const item = "flex h-10 cursor-pointer items-center rounded px-3 text-sm outline-none data-[highlighted]:bg-wash";
  return (
    <DM.Root>
      <DM.Trigger asChild><Button size="icon-sm" variant="ghost" aria-label={`Actions for ${r.agencies?.name} listing`}><MoreHorizontal className="size-4" aria-hidden /></Button></DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={4} className="z-50 min-w-[200px] rounded-[6px] border border-line bg-paper p-1 shadow-xl">
          {canEdit && (
            <>
              <DM.Item className={item} onSelect={onEdit}>Edit</DM.Item>
              {!r.verified_at && <DM.Item className={item} onSelect={() => onAct(r, { verified_at: new Date().toISOString(), verified_by: me.user_id }, "Marked verified")}>Verify</DM.Item>}
              {r.status === "active" && <DM.Item className={item} onSelect={() => onAct(r, { status: "sold" }, "Marked sold")}>Mark sold</DM.Item>}
              {r.status === "active" && <DM.Item className={item} onSelect={() => onAct(r, { status: "withdrawn" }, "Marked withdrawn")}>Mark withdrawn</DM.Item>}
              <DM.Item className={cn(item, "text-red")} onSelect={onRemove}>Remove</DM.Item>
              <DM.Separator className="my-1 h-px bg-line-soft" />
            </>
          )}
          <DM.Item asChild><Link className={item} href="/data-policy#takedown" target="_blank">Takedown / removal request</Link></DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}

// ---------------------------------------------------------------- Agencies
function Agencies({ agencies, loading, refetch }: { agencies: Agency[]; loading: boolean; refetch: () => void }) {
  const { orgId, ws, can, readOnly } = useWorkspace();
  const [add, setAdd] = React.useState(false);
  const [name, setName] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const stats = useQuery({
    queryKey: ["rivals", orgId, "agency-stats"],
    queryFn: async () => {
      const { data, error } = await sb().from("rival_listings").select("agency_id,observed_at").eq("org_id", orgId).is("deleted_at", null).limit(10000);
      if (error) throw error;
      const m = new Map<string, { n: number; last: string }>();
      for (const r of data ?? []) { const s = m.get(r.agency_id) ?? { n: 0, last: "" }; s.n++; if (r.observed_at > s.last) s.last = r.observed_at; m.set(r.agency_id, s); }
      return m;
    },
  });
  const editable = can("rivals.update") && !readOnly;
  if (loading) return <SkeletonRows rows={4} />;
  return (
    <div>
      {can("rivals.create") && !readOnly && <Button size="sm" variant="outline" className="mb-3" onClick={() => setAdd(true)}><Plus className="size-4" aria-hidden />Add agency</Button>}
      {agencies.length === 0 ? <EmptyState title="No agencies on your watchlist" body="Add the rival agencies you compete with in your pockets." /> : (
        <ul className="divide-y divide-line-soft rounded-[6px] border border-line">
          {agencies.map((a) => {
            const s = stats.data?.get(a.id);
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{a.name} {a.watched && <Star className="inline size-3.5 fill-red text-red" aria-label="Watched" />}</p>
                  <p className="text-xs text-mute">{a.city ?? ws.city ?? ""} · {s?.n ?? 0} listing{s?.n === 1 ? "" : "s"} · last seen {s?.last ? formatCalendarDate(s.last) : "—"}</p>
                  {a.notes && <p className="mt-1 text-sm">{a.notes}</p>}
                </div>
                {editable && <Toggle checked={a.watched} label={<span className="text-sm">Watch</span>} onChange={async (v) => { const { error } = await sb().from("agencies").update({ watched: v }).eq("id", a.id); if (error) toast.error(errorMessage(error)); refetch(); }} />}
                <Button asChild size="sm" variant="ghost"><Link href={`/app/competitors?tab=board&agency=${a.id}`}>Listings</Link></Button>
              </li>
            );
          })}
        </ul>
      )}
      {add && (
        <Modal open onOpenChange={(o) => !o && setAdd(false)} size="sm" title="Add agency" footer={<><Button variant="outline" onClick={() => setAdd(false)}>Cancel</Button><Button disabled={name.trim().length < 2} onClick={async () => {
          const { error } = await sb().from("agencies").insert({ org_id: orgId, name: name.trim(), notes: notes.trim() || null, city: ws.city });
          if (error) return toast.error(errorMessage(error));
          toast.success("Agency added"); setAdd(false); setName(""); setNotes(""); refetch();
        }}>Add</Button></>}>
          <div className="space-y-3">
            <Field label="Agency name" htmlFor="ag-name" required><Input id="ag-name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Notes" htmlFor="ag-notes" hint="Business facts only — no personal details."><Textarea id="ag-notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Price bands
type Band = { property_type: string; location_id: string; location: string; n: number; median: number; p25: number; p75: number; low: number; high: number; currency: string; prev_n: number; prev_median: number | null; trend: number | null };

function Bands() {
  const { orgId, can } = useWorkspace();
  const [stale, setStale] = React.useState(false);
  const q = useQuery({
    queryKey: ["rivals", orgId, "bands", stale],
    queryFn: async () => {
      const { data, error } = await sb().rpc("price_bands", { p_org: orgId, p_include_stale: stale, p_days: 60 });
      if (error) throw error;
      return data as Band[];
    },
  });
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-mute">Median, lower and upper quartile asking price by property type and pocket, from the last 60 days. Entries older than 30 days are excluded unless you include them. Shown only when there are at least {MIN_BAND_N} entries.</p>
        <div className="flex items-center gap-3">
          <Toggle checked={stale} onChange={setStale} label={<span className="text-sm">Include 30–60 day old entries</span>} />
          {can("reports.team") && q.data?.length ? (
            <Button size="sm" variant="ghost" onClick={async () => {
              downloadFile("connex-price-bands.csv", toCsv(q.data!.map((b) => ({ pocket: b.location, type: propertyTypeLabel(b.property_type), entries: b.n, p25_rupees: b.n >= MIN_BAND_N ? b.p25 / 100 : "", median_rupees: b.n >= MIN_BAND_N ? b.median / 100 : "", p75_rupees: b.n >= MIN_BAND_N ? b.p75 / 100 : "", trend: b.trend === null ? "" : b.trend > 0 ? "up" : b.trend < 0 ? "down" : "flat" }))));
              await sb().rpc("log_export", { p_org: orgId, p_kind: "price_bands_csv", p_rows: q.data!.length });
            }}><Download className="size-4" aria-hidden />Export CSV</Button>
          ) : null}
        </div>
      </div>
      {q.isLoading && <SkeletonRows rows={4} />}
      {q.data?.length === 0 && <EmptyState title="No price data yet" body="Add rival listings to see price bands per pocket." />}
      {q.data && q.data.length > 0 && (
        <div className="overflow-x-auto rounded-[6px] border border-line">
          <table className="w-full text-left text-sm" data-testid="bands-table">
            <thead className="border-b border-line bg-wash text-[12px] uppercase tracking-wide text-mute">
              <tr>{["Pocket", "Type", "Entries", "Lower quartile", "Median", "Upper quartile", "vs previous 60 d"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {q.data.map((b) => (
                <tr key={`${b.location_id}-${b.property_type}`} className="border-b border-line-soft last:border-0">
                  <td className="px-3 py-2.5 font-semibold">{b.location}</td>
                  <td className="px-3 py-2.5">{propertyTypeLabel(b.property_type)}</td>
                  <td className="tabular px-3 py-2.5">{b.n}</td>
                  {b.n >= MIN_BAND_N ? (
                    <>
                      <td className="tabular px-3 py-2.5">{formatMoney(b.p25, b.currency)}</td>
                      <td className="tabular px-3 py-2.5 font-semibold">{formatMoney(b.median, b.currency)}</td>
                      <td className="tabular px-3 py-2.5">{formatMoney(b.p75, b.currency)}</td>
                      <td className="px-3 py-2.5">{b.trend === null ? <span className="text-xs text-mute">not enough earlier data</span> : b.trend > 0 ? <span className="inline-flex items-center gap-1 text-red"><ArrowUpRight className="size-4" aria-hidden />up</span> : b.trend < 0 ? <span className="inline-flex items-center gap-1 text-green"><ArrowDownRight className="size-4" aria-hidden />down</span> : <span className="inline-flex items-center gap-1"><Minus className="size-4" aria-hidden />flat</span>}</td>
                    </>
                  ) : (
                    <td colSpan={4} className="px-3 py-2.5 text-mute">Not enough data ({b.n} of {MIN_BAND_N} needed)</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Bulk import
const RIVAL_COLS = {
  agency_name: /agency|broker|company|competitor/i,
  property_type: /type|property/i,
  bhk: /bhk|config/i,
  area_sqft: /area|sq\.?\s*ft|size/i,
  location_name: /pocket|location|locality|area name|micro/i,
  price: /price|ask|amount|rate/i,
  observed_at: /date|seen|observed/i,
  source_type: /source\s*type|source/i,
  source_note: /note|remark|comment/i,
} as const;

function RivalImport() {
  const { orgId, me, ws } = useWorkspace();
  const qc = useQueryClient();
  const [rows, setRows] = React.useState<Array<Record<string, unknown>>>([]);
  const [errs, setErrs] = React.useState<Array<{ row: number; error: string; raw: Record<string, unknown> }>>([]);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<null | { created: number; failed: number; id: string }>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const portal = portalManualAvailable(ws);

  async function load(f: File) {
    setErr(null); setDone(null);
    if (f.size > MAX_BYTES) return setErr("Files must be 10 MB or smaller.");
    let table: unknown[][];
    if (f.name.toLowerCase().endsWith(".xlsx")) {
      const { readSheet } = await import("read-excel-file/browser");
      table = (await readSheet(f)).map((r) => r.map((c) => (c instanceof Date ? c.toISOString() : c)));
    } else table = parseDelimited(await f.text());
    if (table.length < 2) return setErr("The file needs a header row and data rows.");
    if (table.length - 1 > 5000) return setErr("At most 5,000 rows per import.");
    const hdr = table[0].map((h) => String(h ?? ""));
    const idx: Record<string, number> = {};
    const used = new Set<number>();
    for (const [k, re] of Object.entries(RIVAL_COLS)) {
      const i = hdr.findIndex((h, j) => !used.has(j) && re.test(h));
      if (i >= 0) { idx[k] = i; used.add(i); }
    }
    const ok: Array<Record<string, unknown>> = [];
    const bad: typeof errs = [];
    const today = todayYmd(ws.timezone);
    table.slice(1).forEach((r, n) => {
      const raw: Record<string, unknown> = {};
      hdr.forEach((h, j) => (raw[h] = r[j] ?? ""));
      const g = (k: string) => (idx[k] === undefined ? "" : String(r[idx[k]] ?? "").trim());
      const problems: string[] = [];
      const price = parseMoneyInput(g("price"));
      if (!g("agency_name")) problems.push("Missing agency");
      if (!g("location_name")) problems.push("Missing pocket");
      if (!price.ok) problems.push(`Price: ${price.error}`);
      const ptype = parsePropertyType(g("property_type"));
      if (!ptype) problems.push("Missing property type");
      const date = parseDateCellSafe(g("observed_at"));
      if (!date) problems.push("Missing or unreadable date seen");
      else if (date > today) problems.push("Date seen is in the future");
      const src = (g("source_type") || "own_observation").toLowerCase().replace(/[\s-]+/g, "_");
      const srcOk = SOURCE_TYPES.some((s) => s.value === src) && (src !== "portal_manual" || portal);
      if (!srcOk) problems.push(`Source type "${g("source_type")}" not allowed`);
      if (g("source_note").length > 200) problems.push("Source note over 200 characters");
      if (problems.length) bad.push({ row: n + 2, error: problems.join("; "), raw });
      else ok.push({ row_number: n + 2, agency_name: g("agency_name"), property_type: ptype, bhk: parseBhk(g("bhk")) ?? "", area_sqft: g("area_sqft").replace(/[^0-9]/g, "") || "", location_name: g("location_name"), price: price.ok ? price.minor : 0, observed_at: date, source_type: src, source_note: g("source_note"), raw });
    });
    setRows(ok); setErrs(bad);
  }

  async function commit() {
    setBusy(true);
    try {
      const { data: imp, error } = await sb().from("imports").insert({ org_id: orgId, kind: "rivals", created_by: me.user_id, filename: "rival-listings" }).select("id").single();
      if (error) throw error;
      let created = 0, failed = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const { data, error: e2 } = await sb().rpc("commit_rival_import", { p_import_id: imp.id, p_rows: rows.slice(i, i + 500) });
        if (e2) throw e2;
        created += (data as { created: number }).created; failed += (data as { failed: number }).failed;
      }
      await sb().rpc("finish_import", { p_import_id: imp.id, p_extra: { invalid: errs.length } });
      setDone({ created, failed: failed + errs.length, id: imp.id });
      toast.success(`Imported ${created} listings`);
      void qc.invalidateQueries({ queryKey: ["rivals", orgId] });
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <Card className="p-5">
      <p className="text-sm text-mute">Columns: agency, property type, BHK, area (sq ft), pocket, price, date seen, source type, source note. Same rules as single entries: facts only, a source for every row, no future dates.</p>
      <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-[5px] border border-line px-4 py-2.5 text-sm font-semibold hover:bg-wash">
        <Upload className="size-4" aria-hidden />Choose .csv or .xlsx
        <input type="file" accept=".csv,.xlsx" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); }} data-testid="rival-import-file" />
      </label>
      {err && <p role="alert" className="mt-3 text-sm font-medium text-red">{err}</p>}
      {(rows.length > 0 || errs.length > 0) && !done && (
        <div className="mt-4 space-y-3">
          <p className="text-sm"><strong>{rows.length}</strong> ready · <strong>{errs.length}</strong> with problems</p>
          {errs.length > 0 && <Button size="sm" variant="ghost" onClick={() => downloadFile("rival-import-errors.csv", toCsv(errs.map((e) => ({ row: e.row, error: e.error, ...e.raw }))))}>Download error rows</Button>}
          <Button loading={busy} disabled={!rows.length} onClick={commit}>Import {rows.length} listings</Button>
        </div>
      )}
      {done && <p className="mt-4 text-sm" role="status">Done: {done.created} imported, {done.failed} not imported.</p>}
    </Card>
  );
}
