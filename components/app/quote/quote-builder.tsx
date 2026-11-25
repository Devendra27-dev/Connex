"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Copy, FileDown, Link2, MessageCircle, Save, XCircle } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/money";
import { ageInDays, formatCalendarDate, formatDateTime, freshness } from "@/lib/time";
import { BHK, PROPERTY_TYPES, bhkLabel, propertyTypeLabel, sourceTypeLabel } from "@/lib/labels";
import { QUOTE_DISCLAIMER, deltaLabel, quoteStats, type EvidenceRow } from "@/lib/quote";
import { whatsAppLink } from "@/lib/phone";
import { cn, copyText, errorMessage } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea, Toggle } from "@/components/ui/form";
import { MoneyInput } from "@/components/ui/inputs";
import { Badge, Card, EmptyState, ErrorState, NoPermission, PageHeader, SkeletonRows } from "@/components/ui/misc";
import { useOrgData, useWorkspace } from "../workspace";

const sb = () => supabaseBrowser();

type SavedQuote = {
  id: string; lead_id: string | null; property_type: string; bhk: string | null; location_ids: string[]; evidence: EvidenceRow[];
  low: number | null; median: number | null; high: number | null; quoted: number; currency: string; notes: string | null; show_lead_name: boolean;
  share_token: string | null; share_expires_at: string | null; share_revoked_at: string | null; created_at: string; created_by: string | null;
};

export function QuotePage() {
  const sp = useSearchParams();
  const { can } = useWorkspace();
  if (!can("quotes.create")) return <NoPermission what="quotes" />;
  const id = sp.get("id");
  return id ? <SavedQuoteView id={id} /> : <QuoteBuilder leadId={sp.get("lead")} />;
}

function QuoteBuilder({ leadId }: { leadId: string | null }) {
  const { orgId, ws, readOnly } = useWorkspace();
  const { locations } = useOrgData();
  const router = useRouter();
  const qc = useQueryClient();
  const lead = useQuery({
    queryKey: ["lead", leadId, "quote-prefill"],
    enabled: !!leadId,
    queryFn: async () => {
      const { data, error } = await sb().from("lead_cards").select("id,name,phone_e164,property_type,bhk,preferred_location_ids,budget_max,consent_status").eq("id", leadId!).maybeSingle();
      if (error) throw error;
      return data as { id: string; name: string; phone_e164: string; property_type: string | null; bhk: string | null; preferred_location_ids: string[]; budget_max: number | null; consent_status: string } | null;
    },
  });
  const [type, setType] = React.useState("apartment");
  const [bhk, setBhk] = React.useState("");
  const [locIds, setLocIds] = React.useState<string[]>([]);
  const [includeStale, setIncludeStale] = React.useState(false);
  const [excluded, setExcluded] = React.useState<Set<string>>(new Set());
  const [quoted, setQuoted] = React.useState<number | null>(null);
  const [notes, setNotes] = React.useState("");
  const [showName, setShowName] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [prefilled, setPrefilled] = React.useState(false);
  if (lead.data && !prefilled) {
    setPrefilled(true);
    if (lead.data.property_type) setType(lead.data.property_type);
    if (lead.data.bhk) setBhk(lead.data.bhk);
    if (lead.data.preferred_location_ids.length) setLocIds(lead.data.preferred_location_ids);
  }

  const rivals = useQuery({
    queryKey: ["rivals", orgId, "quote", type, bhk, locIds, includeStale],
    enabled: locIds.length > 0,
    queryFn: async () => {
      const since = new Date(Date.now() - (includeStale ? 60 : 30) * 86400e3).toISOString().slice(0, 10);
      let q = sb().from("rival_listings").select("id,property_type,bhk,area_sqft,price,currency,observed_at,source_type,source_note,agencies(name),locations(name)")
        .eq("org_id", orgId).is("deleted_at", null).eq("status", "active").eq("property_type", type).in("location_id", locIds).gte("observed_at", since)
        .order("observed_at", { ascending: false }).limit(100);
      if (bhk) q = q.eq("bhk", bhk);
      const { data, error } = await q;
      if (error) throw error;
      type R = { id: string; property_type: string; bhk: string | null; area_sqft: number | null; price: number; currency: string; observed_at: string; source_type: string; source_note: string | null; agencies: { name: string } | null; locations: { name: string } | null };
      return ((data ?? []) as unknown as R[]).map<EvidenceRow>((r) => ({ id: r.id, agency: r.agencies?.name ?? "", location: r.locations?.name ?? "", property_type: r.property_type, bhk: r.bhk, area_sqft: r.area_sqft, price: Number(r.price), currency: r.currency, observed_at: r.observed_at, source_type: r.source_type, source_note: r.source_note }));
    },
  });
  const rows = React.useMemo(() => rivals.data ?? [], [rivals.data]);
  const included = React.useMemo(() => new Set(rows.filter((r) => !excluded.has(r.id)).map((r) => r.id)), [rows, excluded]);
  const s = quoteStats(rows, included, quoted);

  async function save() {
    if (!quoted) return toast.error("Enter your quote");
    setBusy(true);
    const evidence = rows.filter((r) => included.has(r.id));
    const { data, error } = await sb().from("quotes").insert({
      org_id: orgId, lead_id: leadId, property_type: type, bhk: bhk || null, location_ids: locIds, rival_ids: evidence.map((r) => r.id), evidence,
      low: s.low, median: s.median, high: s.high, quoted, currency: ws.currency, notes: notes.trim() || null, show_lead_name: showName,
    }).select("id").single();
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success("Quote saved");
    if (leadId) void qc.invalidateQueries({ queryKey: ["lead", leadId] });
    router.replace(`/app/quote?id=${data.id}`);
  }

  return (
    <div>
      {leadId && <Link href={`/app/leads/${leadId}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-mute hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Back to lead</Link>}
      <PageHeader eyebrow="Quote with evidence" title={lead.data ? `Quote for ${lead.data.name}` : "Build a quote"} sub="Back your price with what rival agencies are asking in the same pocket — dated and sourced." />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Property type" htmlFor="q-type"><Select id="q-type" value={type} onChange={(e) => { setType(e.target.value); setExcluded(new Set()); }}>{PROPERTY_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select></Field>
            <Field label="BHK" htmlFor="q-bhk"><Select id="q-bhk" value={bhk} onChange={(e) => { setBhk(e.target.value); setExcluded(new Set()); }}><option value="">Any</option>{BHK.map((b) => <option key={b} value={b}>{b} BHK</option>)}</Select></Field>
            <fieldset className="sm:col-span-2">
              <legend className="mb-1.5 text-[13px] font-semibold">Pockets</legend>
              <div className="flex flex-wrap gap-2">
                {locations.map((l) => {
                  const on = locIds.includes(l.id);
                  return <button key={l.id} type="button" aria-pressed={on} onClick={() => { setLocIds(on ? locIds.filter((x) => x !== l.id) : [...locIds, l.id]); setExcluded(new Set()); }}
                    className={cn("h-9 rounded-[5px] border px-3 text-sm", on ? "border-ink bg-ink text-paper" : "border-line hover:bg-wash")}>{l.name}</button>;
                })}
              </div>
            </fieldset>
            <div className="sm:col-span-2"><Toggle checked={includeStale} onChange={setIncludeStale} label={<span className="text-sm">Include entries 31–60 days old (marked stale)</span>} /></div>
          </Card>
          {locIds.length === 0 && <EmptyState title="Pick at least one pocket" body="We'll list rival asking prices for the same type there." />}
          {rivals.isLoading && locIds.length > 0 && <SkeletonRows rows={4} />}
          {rivals.isError && <ErrorState message={errorMessage(rivals.error)} onRetry={() => rivals.refetch()} />}
          {rivals.data && rows.length === 0 && <EmptyState title="No matching rival listings" body={`Nothing recorded for ${bhk ? bhk + " BHK " : ""}${propertyTypeLabel(type)} in these pockets in the last ${includeStale ? 60 : 30} days.`} action={{ label: "Add a listing", href: "/app/competitors" }} />}
          {rows.length > 0 && (
            <div className="overflow-x-auto rounded-[6px] border border-line">
              <table className="w-full text-left text-sm" data-testid="quote-evidence">
                <thead className="border-b border-line bg-wash text-[12px] uppercase tracking-wide text-mute">
                  <tr><th scope="col" className="px-3 py-2.5"><span className="sr-only">Include</span></th>{["Agency", "Pocket", "Asking", "Seen", "Source"].map((h) => <th key={h} scope="col" className="px-3 py-2.5 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const fr = freshness(r.observed_at, new Date(), ws.timezone);
                    return (
                      <tr key={r.id} className={cn("border-b border-line-soft last:border-0", !included.has(r.id) && "text-mute-2 line-through")}>
                        <td className="px-3 py-2"><input type="checkbox" className="size-5 accent-[#0A0A0A]" aria-label={`Include ${r.agency} ${r.location}`} checked={included.has(r.id)}
                          onChange={(e) => setExcluded((x) => { const n = new Set(x); if (e.target.checked) n.delete(r.id); else n.add(r.id); return n; })} /></td>
                        <td className="px-3 py-2 font-semibold">{r.agency}</td>
                        <td className="px-3 py-2">{r.location}{r.bhk ? ` · ${bhkLabel(r.bhk)}` : ""}</td>
                        <td className="tabular px-3 py-2 font-semibold">{formatMoney(r.price, r.currency)}</td>
                        <td className={cn("whitespace-nowrap px-3 py-2", fr === "aging" && "text-amber", fr === "stale" && "text-mute-2")}>{formatCalendarDate(r.observed_at)} ({ageInDays(r.observed_at, new Date(), ws.timezone)} d){fr === "stale" && <Badge tone="muted" className="ml-1">stale</Badge>}</td>
                        <td className="px-3 py-2 text-xs">{sourceTypeLabel(r.source_type)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="space-y-4">
          <div className="grid grid-cols-3 overflow-hidden rounded-[6px] bg-ink text-paper" data-testid="quote-stats">
            {([["Low", s.low], ["Median", s.median], ["High", s.high]] as const).map(([label, v]) => (
              <div key={label} className="px-4 py-4"><p className="text-xs uppercase tracking-wide text-paper/60">{label}</p><p className="tabular mt-1 text-xl font-semibold">{v === null ? "—" : formatMoney(v, ws.currency)}</p></div>
            ))}
          </div>
          <p className="text-xs text-mute">From {s.n} included rival ask{s.n === 1 ? "" : "s"}.</p>
          <Card className="space-y-4 p-5">
            <Field label="Our quote" htmlFor="q-quote" required><MoneyInput id="q-quote" value={quoted} currency={ws.currency} onChange={setQuoted} required /></Field>
            <p className={cn("text-sm font-semibold", s.deltaPct !== null && Math.abs(s.deltaPct) > 15 && "text-red")} data-testid="quote-delta">{deltaLabel(s.deltaPct)}</p>
            <Field label="Notes (shown on the quote)" htmlFor="q-notes"><Textarea id="q-notes" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Includes covered parking; ready possession" /></Field>
            {leadId && <Toggle checked={showName} onChange={setShowName} label={<span className="text-sm">Show the lead&apos;s name on the PDF / share page</span>} />}
            <p className="text-xs text-mute">{QUOTE_DISCLAIMER}</p>
            <Button className="w-full" loading={busy} disabled={readOnly || !quoted} onClick={save} data-testid="quote-save"><Save className="size-4" aria-hidden />Save quote</Button>
          </Card>
        </div>
      </div>
    </div>
  );
}

function SavedQuoteView({ id }: { id: string }) {
  const { ws, readOnly } = useWorkspace();
  const { locationName, memberName } = useOrgData();
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const q = useQuery({
    queryKey: ["quote", id],
    queryFn: async () => {
      const { data, error } = await sb().from("quotes").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as SavedQuote | null;
    },
  });
  const lead = useQuery({
    queryKey: ["quote", id, "lead"],
    enabled: !!q.data?.lead_id,
    queryFn: async () => (await sb().from("lead_cards").select("id,name,phone_e164,consent_status").eq("id", q.data!.lead_id!).maybeSingle()).data as { id: string; name: string; phone_e164: string; consent_status: string } | null,
  });
  if (q.isLoading) return <SkeletonRows rows={5} />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const x = q.data;
  if (!x) return <NoPermission what="this quote" />;
  const active = !!x.share_token && !x.share_revoked_at && !!x.share_expires_at && new Date(x.share_expires_at) > new Date();
  const shareUrl = x.share_token ? `${window.location.origin}/q/${x.share_token}` : "";
  async function share(revoke = false) {
    setBusy(true);
    const { error } = await sb().rpc("share_quote", { p_quote: id, p_revoke: revoke });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success(revoke ? "Share link revoked" : "Share link ready (valid 7 days)");
    void qc.invalidateQueries({ queryKey: ["quote", id] });
  }
  const s = { low: x.low, median: x.median, high: x.high };
  const delta = x.median ? ((x.quoted - x.median) / x.median) * 100 : null;
  return (
    <div>
      {x.lead_id && <Link href={`/app/leads/${x.lead_id}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-mute hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Back to lead</Link>}
      <PageHeader eyebrow="Saved quote" title={`${[bhkLabel(x.bhk), propertyTypeLabel(x.property_type)].filter(Boolean).join(" ")} · ${formatMoney(x.quoted, x.currency)}`}
        sub={`${x.location_ids.map(locationName).join(", ")} · ${formatDateTime(x.created_at, ws.timezone)} by ${memberName(x.created_by)}${lead.data ? ` · for ${lead.data.name}` : ""}`}
        actions={<Button asChild variant="outline"><a href={`/api/quotes/${id}/pdf`} target="_blank" rel="noopener" data-testid="quote-pdf"><FileDown className="size-4" aria-hidden />Export PDF</a></Button>} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="overflow-x-auto rounded-[6px] border border-line">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-wash text-[12px] uppercase tracking-wide text-mute"><tr>{["Agency", "Pocket", "Asking", "Seen", "Source"].map((h) => <th key={h} scope="col" className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{x.evidence.map((r) => (
              <tr key={r.id} className="border-b border-line-soft last:border-0"><td className="px-3 py-2 font-semibold">{r.agency}</td><td className="px-3 py-2">{r.location}</td><td className="tabular px-3 py-2">{formatMoney(r.price, r.currency)}</td><td className="px-3 py-2">{formatCalendarDate(r.observed_at)}</td><td className="px-3 py-2 text-xs">{sourceTypeLabel(r.source_type)}</td></tr>
            ))}</tbody>
          </table>
          {x.evidence.length === 0 && <p className="p-4 text-sm text-mute">No rival evidence was included.</p>}
        </div>
        <div className="space-y-4">
          <div className="grid grid-cols-3 overflow-hidden rounded-[6px] bg-ink text-paper">
            {([["Low", s.low], ["Median", s.median], ["High", s.high]] as const).map(([label, v]) => (
              <div key={label} className="px-4 py-4"><p className="text-xs uppercase tracking-wide text-paper/60">{label}</p><p className="tabular mt-1 text-xl font-semibold">{v === null ? "—" : formatMoney(v, x.currency)}</p></div>
            ))}
          </div>
          <Card className="space-y-3 p-5">
            <p className="text-sm">Our quote <strong className="tabular">{formatMoney(x.quoted, x.currency)}</strong> — {deltaLabel(delta)}</p>
            {x.notes && <p className="whitespace-pre-wrap text-sm">{x.notes}</p>}
            <p className="text-xs text-mute">{QUOTE_DISCLAIMER}</p>
          </Card>
          <Card className="space-y-3 p-5" data-testid="share-card">
            <h2 className="font-semibold">Share link</h2>
            {active ? (
              <>
                <p className="break-all rounded bg-wash p-2 text-xs">{shareUrl}</p>
                <p className="text-xs text-mute">View-only · expires {formatDateTime(x.share_expires_at!, ws.timezone)}</p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={async () => { if (await copyText(shareUrl)) toast.success("Link copied"); }}><Copy className="size-4" aria-hidden />Copy</Button>
                  {lead.data && lead.data.consent_status !== "withdrawn" && <Button asChild size="sm" variant="outline"><a href={whatsAppLink(lead.data.phone_e164, `Here is the price comparison for your property search: ${shareUrl}`)} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4" aria-hidden />WhatsApp</a></Button>}
                  {!readOnly && <Button size="sm" variant="danger" loading={busy} onClick={() => share(true)}><XCircle className="size-4" aria-hidden />Revoke</Button>}
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-mute">{x.share_revoked_at ? "The last link was revoked." : x.share_token ? "The last link has expired." : "Create a view-only link that expires in 7 days."}</p>
                {!readOnly && <Button size="sm" loading={busy} onClick={() => share(false)} data-testid="share-create"><Link2 className="size-4" aria-hidden />Create share link</Button>}
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
