import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";

config({ path: ".env.local" });
export const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export function anon() {
  return createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
}
export async function login(email: string, password: string): Promise<SupabaseClient> {
  const sb = anon();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return sb;
}
export const admin = () => login(process.env.SUPER_ADMIN_EMAIL!, process.env.SUPER_ADMIN_PASSWORD!);
export const tempPassword = () => `T-${randomBytes(9).toString("base64url")}`;
export const uid = () => randomUUID();
let phoneCounter = Math.floor(Math.random() * 80000) + 10000;
export const testPhone = () => `+9199${String(phoneCounter++).padStart(8, "0")}`;

export function must<T>(r: { data: T; error: { message: string } | null }, what = "op"): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
}

/** Creates an is_demo test workspace (so it can be hard-deleted) and returns its owner session. */
export async function makeWorkspace(adminSb: SupabaseClient, label: string, extra: Record<string, unknown> = {}) {
  const email = `owner+${label}-${Date.now()}@rls-test.connex.test`;
  const password = tempPassword();
  const r = must(await adminSb.rpc("admin_create_org", {
    p: { name: `RLS test ${label}`, city: "Nashik", is_demo: true, owner_name: `Owner ${label}`, owner_email: email, temp_password: password, ...extra },
  }), "create org") as { org_id: string; owner_user_id: string };
  const owner = await login(email, password);
  return { orgId: r.org_id, ownerId: r.owner_user_id, owner, email, password };
}

export async function addMember(owner: SupabaseClient, orgId: string, role: "manager" | "agent", label: string) {
  const email = `${role}+${label}-${Date.now()}@rls-test.connex.test`;
  const password = tempPassword();
  const r = must(await owner.rpc("create_member", { p_org: orgId, p_email: email, p_name: `${role} ${label}`, p_role: role, p_temp_password: password }), "member") as { user_id: string };
  return { userId: r.user_id, sb: await login(email, password), email, password };
}

export async function stageId(sb: SupabaseClient, orgId: string, key: string) {
  const d = must(await sb.from("pipeline_stages").select("id").eq("org_id", orgId).eq("key", key).single(), "stage") as { id: string };
  return d.id;
}
