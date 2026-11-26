import type { NextRequest } from "next/server";
import * as webpush from "web-push";
import { supabaseAnon } from "@/lib/supabase/server";
import { cronSecret } from "@/lib/cron";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Pending = { id: string; title: string; body: string | null; link: string | null; subscriptions: Array<{ endpoint: string; p256dh: string; auth: string }> };

/** Delivers pending in-app notifications as Web Push. Idempotent: each notification is marked pushed once. */
async function handle(req: NextRequest) {
  const secret = cronSecret(req);
  if (!secret) return Response.json({ error: "forbidden" }, { status: 403 });
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return Response.json({ skipped: "VAPID keys not configured" });
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || `mailto:${process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@example.invalid"}`, pub, priv);
  const sb = supabaseAnon();
  const { data, error } = await sb.rpc("cron_pending_pushes", { p_secret: secret });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const pending = (data ?? []) as Pending[];
  const done: string[] = [];
  const dead: string[] = [];
  for (const n of pending) {
    for (const s of n.subscriptions) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: n.title, body: n.body ?? "", url: n.link ?? "/app" }), { TTL: 3600 });
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.endpoint);
      }
    }
    done.push(n.id);
  }
  if (done.length || dead.length) await sb.rpc("cron_mark_pushed", { p_secret: secret, p_ids: done, p_dead_endpoints: dead });
  return Response.json({ pushed: done.length, removed_subscriptions: dead.length });
}
export const GET = handle;
export const POST = handle;
