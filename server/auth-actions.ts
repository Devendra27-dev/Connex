"use server";
import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";

async function clientKey() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "unknown").split(",")[0].trim();
  return createHash("sha256").update(`connex:${ip}`).digest("hex").slice(0, 32);
}

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200), next: z.string().optional() });

export type LoginState = { error?: string; paused?: boolean; redirectTo?: string };

export async function loginAction(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password"), next: formData.get("next") ?? undefined });
  if (!parsed.success) return { error: "Enter your email and password." };
  const { email, password, next } = parsed.data;
  const client = await clientKey();
  const sb = await supabaseServer();

  const { data: allowed } = await sb.rpc("login_allowed", { p_email: email, p_client: client });
  if (allowed === false) return { error: "Too many sign-in attempts. Wait 15 minutes and try again, or ask your workspace owner to reset your password." };

  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    await sb.rpc("record_failed_login", { p_email: email, p_client: client });
    return { error: "Email or password is incorrect." };
  }
  const { data: status } = await sb.rpc("workspace_status_for_login");
  if (status === "suspended") {
    await sb.auth.signOut();
    return { paused: true };
  }
  await sb.rpc("record_login");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  return { redirectTo: status === "admin" ? (safeNext?.startsWith("/admin") ? safeNext : "/admin") : safeNext ?? "/app" };
}
