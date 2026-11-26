import "server-only";
import type { NextRequest } from "next/server";

export function cronSecret(req: NextRequest): string | null {
  const expected = process.env.CRON_SECRET;
  if (!expected) return null;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (got.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0 ? expected : null;
}
