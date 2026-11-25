"use server";
import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { supabaseAnon } from "@/lib/supabase/server";
import { normalisePhone } from "@/lib/phone";
import { demoRequestSchema, publicFormSchema } from "@/lib/validators";

/** Salted hash of the client IP: used only as a rate-limit key, never stored raw (no PII in logs). */
export async function clientHash() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "unknown").split(",")[0].trim();
  return createHash("sha256").update(`connex:${ip}`).digest("hex").slice(0, 32);
}

type Result = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

function rpcError(message: string, hint?: string | null): Result {
  if (hint === "rate_limited") return { ok: false, error: "Too many submissions from your connection. Please try again in an hour." };
  return { ok: false, error: message || "Something went wrong — please try again." };
}

export async function submitPublicForm(token: string, input: Record<string, unknown>): Promise<Result> {
  const parsed = publicFormSchema.safeParse(input);
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] = i.message;
    return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fe };
  }
  const v = parsed.data;
  if (v.website) return { ok: true }; // honeypot: pretend success, store nothing
  const phone = normalisePhone(v.phone, (String(input.country ?? "IN") as never));
  if (!phone.ok) return { ok: false, error: phone.error, fieldErrors: { phone: phone.error } };
  const { error } = await supabaseAnon().rpc("submit_public_form", {
    p_token: token, p_name: v.name, p_phone_e164: phone.e164, p_email: v.email || null, p_interest: v.interest || null,
    p_message: v.message || null, p_consent: true, p_consent_version: Number(input.consent_version) || null, p_client: await clientHash(),
  });
  if (error) return rpcError(error.message, error.hint);
  return { ok: true };
}

export async function submitDemoRequest(input: Record<string, unknown>): Promise<Result> {
  const parsed = demoRequestSchema.safeParse(input);
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] = i.message;
    return { ok: false, error: "Please check the highlighted fields.", fieldErrors: fe };
  }
  const v = parsed.data;
  if (v.website) return { ok: true };
  const phone = normalisePhone(v.phone, "IN");
  if (!phone.ok) return { ok: false, error: phone.error, fieldErrors: { phone: phone.error } };
  const { error } = await supabaseAnon().rpc("submit_demo_request", {
    p: { name: v.name, brokerage: v.brokerage, city: v.city, team_size: v.team_size, phone: phone.e164, best_time: v.best_time, message: v.message, consent: true },
    p_client: await clientHash(),
  });
  if (error) return rpcError(error.message, error.hint);
  return { ok: true };
}

export async function submitTakedown(input: { name: string; contact: string; agency?: string; details: string; website?: string }): Promise<Result> {
  if (input.website) return { ok: true };
  if (!input.name?.trim() || !input.contact?.trim() || (input.details ?? "").trim().length < 10) {
    return { ok: false, error: "Please fill in your name, a way to reach you, and the details (at least 10 characters)." };
  }
  const { error } = await supabaseAnon().rpc("submit_takedown", {
    p: { name: input.name.slice(0, 120), contact: input.contact.slice(0, 200), agency: (input.agency ?? "").slice(0, 120), details: input.details.slice(0, 3000) },
    p_client: await clientHash(),
  });
  if (error) return rpcError(error.message, error.hint);
  return { ok: true };
}
