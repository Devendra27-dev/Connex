import type { NextRequest } from "next/server";
import { supabaseAnon } from "@/lib/supabase/server";
import { cronSecret } from "@/lib/cron";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Digest = { id: string; org_name: string; for_date: string; payload: Record<string, number | unknown>; recipients: string[] };

/** Emails the owner digest only when RESEND_API_KEY is set; otherwise the digest lives in-app (Overview). */
async function handle(req: NextRequest) {
  const secret = cronSecret(req);
  if (!secret) return Response.json({ error: "forbidden" }, { status: 403 });
  const key = process.env.RESEND_API_KEY;
  if (!key) return Response.json({ skipped: "RESEND_API_KEY not configured — digest is shown in-app only" });
  const from = process.env.DIGEST_FROM_EMAIL || process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
  if (!from) return Response.json({ skipped: "No sender address configured" });
  const sb = supabaseAnon();
  const { data, error } = await sb.rpc("cron_pending_digest_emails", { p_secret: secret });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const sent: string[] = [];
  for (const d of (data ?? []) as Digest[]) {
    if (!d.recipients.length) { sent.push(d.id); continue; }
    const p = d.payload as Record<string, number>;
    const lines = [
      `New leads today: ${p.new_leads_today}`, `Contacts logged: ${p.contacts_today}`, `Not contacted now: ${p.not_contacted_now}`,
      `Overdue follow-ups: ${p.overdue_followups}`, `Hot leads: ${p.hot_leads}`, `Site visits tomorrow: ${p.visits_tomorrow}`,
      `Won today: ${p.won_today}`, `Rival entries today: ${p.rival_entries_today}`,
    ];
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: d.recipients, subject: `${d.org_name} — Connex digest ${d.for_date}`, text: `${lines.join("\n")}\n\nOpen Connex: ${site}/app/reports` }),
    });
    if (r.ok) sent.push(d.id);
  }
  if (sent.length) await sb.rpc("cron_mark_digest_emailed", { p_secret: secret, p_ids: sent });
  return Response.json({ emailed: sent.length });
}
export const GET = handle;
export const POST = handle;
