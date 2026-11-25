import type { NextRequest } from "next/server";
import { apiKeyFrom, json, problem, readJson, rpcProblem, zodProblem } from "@/lib/api";
import { apiLeadSchema } from "@/lib/validators";
import { normalisePhone } from "@/lib/phone";
import { supabaseAnon } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** POST /api/v1/leads — create a lead. Money fields are integer minor units (paise / cents). */
export async function POST(req: NextRequest) {
  const key = apiKeyFrom(req);
  if (!key) return problem(401, "Missing API key (Authorization: Bearer <key>)");
  const b = await readJson(req);
  if (!b.ok) return b.res;
  const parsed = apiLeadSchema.safeParse(b.body);
  if (!parsed.success) return zodProblem(parsed.error);
  const v = parsed.data;
  const phone = normalisePhone(v.phone, (v.phone_country ?? "IN") as never);
  if (!phone.ok) return problem(422, "Validation failed", [{ path: "phone", message: phone.error }]);
  if (v.budget_min && v.budget_max && v.budget_min > v.budget_max) return problem(422, "Validation failed", [{ path: "budget_max", message: "must be ≥ budget_min" }]);
  const { data, error } = await supabaseAnon().rpc("api_create_lead", { p_key: key, p: { ...v, phone: phone.e164 } });
  if (error) return rpcProblem(error);
  return json({ data }, 201);
}

/** GET /api/v1/leads?limit=50&offset=0&updated_since=ISO */
export async function GET(req: NextRequest) {
  const key = apiKeyFrom(req);
  if (!key) return problem(401, "Missing API key (Authorization: Bearer <key>)");
  const sp = req.nextUrl.searchParams;
  const limit = Math.min(Math.max(Number(sp.get("limit") ?? 50) || 50, 1), 200);
  const offset = Math.max(Number(sp.get("offset") ?? 0) || 0, 0);
  const since = sp.get("updated_since");
  if (since && isNaN(Date.parse(since))) return problem(422, "updated_since must be an ISO date-time");
  const { data, error } = await supabaseAnon().rpc("api_list_leads", { p_key: key, p_limit: limit, p_offset: offset, p_updated_since: since });
  if (error) return rpcProblem(error);
  return json(data);
}
