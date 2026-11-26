import type { NextRequest } from "next/server";
import { supabaseAnon } from "@/lib/supabase/server";
import { cronSecret } from "@/lib/cron";

export const dynamic = "force-dynamic";
const JOBS = new Set(["webhooks", "reminders", "digests", "cleanup"]);

/** Vercel Cron entry point for DB jobs (also scheduled in pg_cron; every job is idempotent). */
async function handle(req: NextRequest, ctx: { params: Promise<{ job: string }> }) {
  const secret = cronSecret(req);
  if (!secret) return Response.json({ error: "forbidden" }, { status: 403 });
  const { job } = await ctx.params;
  if (!JOBS.has(job)) return Response.json({ error: "unknown job" }, { status: 404 });
  const { data, error } = await supabaseAnon().rpc("cron_run", { p_secret: secret, p_job: job });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json(data);
}
export const GET = handle;
export const POST = handle;
