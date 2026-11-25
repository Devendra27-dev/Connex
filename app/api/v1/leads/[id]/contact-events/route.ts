import type { NextRequest } from "next/server";
import { apiKeyFrom, json, problem, readJson, rpcProblem, zodProblem } from "@/lib/api";
import { apiEventSchema } from "@/lib/validators";
import { supabaseAnon } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** POST /api/v1/leads/:id/contact-events — append to the Contact Ledger. Send your own `id` (UUID) for idempotency. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const key = apiKeyFrom(req);
  if (!key) return problem(401, "Missing API key (Authorization: Bearer <key>)");
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return problem(404, "Lead not found");
  const b = await readJson(req);
  if (!b.ok) return b.res;
  const parsed = apiEventSchema.safeParse(b.body);
  if (!parsed.success) return zodProblem(parsed.error);
  const { data, error } = await supabaseAnon().rpc("api_log_event", { p_key: key, p_lead: id, p: parsed.data });
  if (error) return rpcProblem(error);
  const d = data as { duplicate: boolean };
  return json({ data }, d.duplicate ? 200 : 201);
}
