import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { ZodError } from "zod";

export function apiKeyFrom(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return req.headers.get("x-api-key")?.trim() ?? null;
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function problem(status: number, title: string, detail?: unknown) {
  return json({ error: { status, title, ...(detail ? { detail } : {}) } }, status);
}

export function zodProblem(e: ZodError) {
  return problem(422, "Validation failed", e.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
}

/** Map Postgres/PostgREST error codes from our RPCs to HTTP. */
export function rpcProblem(err: { code?: string; message: string; hint?: string | null }) {
  const c = err.code ?? "";
  if (c === "28000") return problem(401, "Invalid or revoked API key");
  if (err.hint === "rate_limited") return problem(429, err.message);
  if (c === "42501") return problem(403, err.message);
  if (c === "P0002") return problem(404, err.message);
  if (c === "23505") return problem(409, err.message);
  if (["22023", "23514", "22P02", "23502"].includes(c)) return problem(422, err.message);
  return problem(400, err.message);
}

export async function readJson(req: NextRequest): Promise<{ ok: true; body: unknown } | { ok: false; res: NextResponse }> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 100_000) return { ok: false, res: problem(413, "Body too large (max 100 KB)") };
  try {
    return { ok: true, body: await req.json() };
  } catch {
    return { ok: false, res: problem(400, "Body must be valid JSON") };
  }
}
