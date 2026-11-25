import type { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { renderQuotePdf } from "@/server/pdf/quote-pdf";
import type { EvidenceRow } from "@/lib/quote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return new Response("Sign in required", { status: 401 });
  // RLS decides visibility: an agent can only fetch quotes on their own leads.
  const { data: q } = await sb.from("quotes").select("*").eq("id", id).maybeSingle();
  if (!q) return new Response("Not found", { status: 404 });
  const [{ data: org }, { data: locs }, { data: lead }, { data: agent }] = await Promise.all([
    sb.from("orgs").select("name,city,logo_data_url,timezone").eq("id", q.org_id).single(),
    sb.from("locations").select("name").in("id", q.location_ids ?? []),
    q.lead_id ? sb.from("leads").select("name").eq("id", q.lead_id).maybeSingle() : Promise.resolve({ data: null }),
    q.created_by ? sb.from("profiles").select("name,email").eq("id", q.created_by).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const pdf = await renderQuotePdf({
    orgName: org?.name ?? "", orgCity: org?.city ?? null, logoDataUrl: org?.logo_data_url ?? null,
    leadName: q.show_lead_name ? (lead as { name: string } | null)?.name ?? null : null,
    agentName: (agent as { name: string; email: string } | null)?.name || null,
    propertyType: q.property_type, bhk: q.bhk, locations: (locs ?? []).map((l: { name: string }) => l.name), evidence: (q.evidence ?? []) as EvidenceRow[],
    low: q.low, median: q.median, high: q.high, quoted: q.quoted, currency: q.currency, notes: q.notes, createdAt: q.created_at, tz: org?.timezone ?? "Asia/Kolkata",
  });
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="connex-quote-${id.slice(0, 8)}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
