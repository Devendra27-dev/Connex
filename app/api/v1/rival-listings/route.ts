import type { NextRequest } from "next/server";
import { apiKeyFrom, json, problem, readJson, rpcProblem, zodProblem } from "@/lib/api";
import { apiRivalSchema } from "@/lib/validators";
import { supabaseAnon } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** POST /api/v1/rival-listings — business facts only (no seller names, phones, descriptions or URLs). */
export async function POST(req: NextRequest) {
  const key = apiKeyFrom(req);
  if (!key) return problem(401, "Missing API key (Authorization: Bearer <key>)");
  const b = await readJson(req);
  if (!b.ok) return b.res;
  const parsed = apiRivalSchema.safeParse(b.body);
  if (!parsed.success) return zodProblem(parsed.error);
  const { data, error } = await supabaseAnon().rpc("api_create_rival", { p_key: key, p: parsed.data });
  if (error) return rpcProblem(error);
  return json({ data }, 201);
}
