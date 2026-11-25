import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseAnon } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/money";
import { formatCalendarDate, formatDate } from "@/lib/time";
import { bhkLabel, propertyTypeLabel, sourceTypeLabel } from "@/lib/labels";
import { QUOTE_DISCLAIMER, deltaLabel, type EvidenceRow } from "@/lib/quote";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Price comparison", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

type Shared = {
  quote: { property_type: string; bhk: string | null; evidence: EvidenceRow[]; low: number | null; median: number | null; high: number | null; quoted: number; currency: string; notes: string | null; created_at: string; expires_at: string; locations: string[] | null };
  lead_name: string | null; org: { name: string; city: string | null; logo_data_url: string | null }; agent: string | null;
};

export default async function SharedQuote({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{20,64}$/.test(token)) notFound();
  const { data } = await supabaseAnon().rpc("get_shared_quote", { p_token: token });
  if (!data) notFound();
  const d = data as Shared;
  const q = d.quote;
  const what = [bhkLabel(q.bhk), propertyTypeLabel(q.property_type)].filter(Boolean).join(" ");
  const delta = q.median ? ((q.quoted - q.median) / q.median) * 100 : null;
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <header className="mb-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- small data-URL logo */}
          {d.org.logo_data_url ? <img src={d.org.logo_data_url} alt={`${d.org.name} logo`} className="h-9 w-auto" /> : null}
          <p className="text-lg font-semibold">{d.org.name}</p>
        </div>
        <Logo />
      </header>
      <p className="eyebrow">Quote with evidence</p>
      <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.02em]">{what} · {(q.locations ?? []).join(", ")}</h1>
      <p className="mt-1 text-sm text-mute">{d.lead_name ? `Prepared for ${d.lead_name} · ` : ""}{formatDate(q.created_at)}{d.agent ? ` · by ${d.agent}` : ""} · link valid until {formatDate(q.expires_at)}</p>
      <div className="mt-6 grid grid-cols-3 overflow-hidden rounded-[6px] bg-ink text-paper">
        {([["Lowest rival ask", q.low], ["Median rival ask", q.median], ["Highest rival ask", q.high]] as const).map(([l, v]) => (
          <div key={l} className="p-4"><p className="text-[11px] uppercase tracking-wide text-paper/60">{l}</p><p className="tabular mt-1 text-xl font-semibold">{v === null ? "—" : formatMoney(v, q.currency)}</p></div>
        ))}
      </div>
      <section className="mt-4 rounded-[6px] border-2 border-red p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-mute">Our quote</p>
        <p className="tabular mt-1 text-3xl font-semibold">{formatMoney(q.quoted, q.currency)}</p>
        <p className="mt-1 text-sm text-mute">{deltaLabel(delta)} · based on {q.evidence.length} rival asking price{q.evidence.length === 1 ? "" : "s"}</p>
        {q.notes && <p className="mt-3 whitespace-pre-wrap">{q.notes}</p>}
      </section>
      <div className="mt-6 overflow-x-auto rounded-[6px] border border-line">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Rival asking prices used as evidence</caption>
          <thead className="bg-wash text-[12px] uppercase tracking-wide text-mute"><tr>{["Agency", "Pocket", "Asking", "Date seen", "Source"].map((h) => <th key={h} scope="col" className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
          <tbody>{q.evidence.map((r) => (
            <tr key={r.id} className="border-t border-line-soft"><td className="px-3 py-2 font-semibold">{r.agency}</td><td className="px-3 py-2">{r.location}</td><td className="tabular px-3 py-2">{formatMoney(r.price, r.currency)}</td><td className="px-3 py-2">{formatCalendarDate(r.observed_at)}</td><td className="px-3 py-2">{sourceTypeLabel(r.source_type)}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <p className="mt-6 text-xs text-mute">{QUOTE_DISCLAIMER} Asking prices are not sale prices.</p>
    </main>
  );
}
