"use client";
// Offline-first writes for the two things agents do in the field: logging a contact outcome and
// quick-adding a lead. Each op carries a client-generated UUID used as the idempotency key, so a
// retried sync can never create duplicates (log_contact_event returns the existing row; lead insert
// with the same primary key fails with 23505, which we treat as "already synced").
import { openDB, type IDBPDatabase } from "idb";
import { supabaseBrowser } from "@/lib/supabase/client";

export type QueuedOp =
  | { id: string; kind: "contact_event"; created_at: string; attempts: number; last_error?: string; payload: Record<string, unknown> }
  | { id: string; kind: "quick_lead"; created_at: string; attempts: number; last_error?: string; payload: Record<string, unknown> };

const DB = "connex-offline";
let dbp: Promise<IDBPDatabase> | null = null;
function db() {
  if (!dbp) {
    dbp = openDB(DB, 1, {
      upgrade(d) {
        d.createObjectStore("ops", { keyPath: "id" });
        d.createObjectStore("cache");
      },
    });
  }
  return dbp;
}

const listeners = new Set<(n: number) => void>();
export function onQueueChange(fn: (n: number) => void) {
  listeners.add(fn);
  void pendingCount().then(fn);
  return () => listeners.delete(fn);
}
async function emit() {
  const n = await pendingCount();
  listeners.forEach((l) => l(n));
}

export async function enqueue(op: Omit<QueuedOp, "attempts" | "created_at">) {
  const d = await db();
  await d.put("ops", { ...op, attempts: 0, created_at: new Date().toISOString() });
  await emit();
}
export async function pendingCount() {
  try {
    return (await (await db()).count("ops")) as number;
  } catch {
    return 0;
  }
}
export async function pendingOps(): Promise<QueuedOp[]> {
  return (await (await db()).getAll("ops")) as QueuedOp[];
}

export function isNetworkError(e: unknown) {
  const msg = String((e as Error)?.message ?? e);
  return (typeof navigator !== "undefined" && !navigator.onLine) || /Failed to fetch|NetworkError|fetch failed|Load failed|network/i.test(msg);
}

/** Runs one op against the server. Returns "ok" | "retry" | "drop" (permanent failure). */
async function run(op: QueuedOp): Promise<"ok" | "retry" | { drop: string }> {
  const sb = supabaseBrowser();
  try {
    if (op.kind === "contact_event") {
      const { error } = await sb.rpc("log_contact_event", op.payload);
      if (!error) return "ok";
      if (isNetworkError(error)) return "retry";
      return { drop: error.message };
    }
    const { error } = await sb.from("leads").insert(op.payload);
    if (!error) return "ok";
    if (error.code === "23505" && /leads_pkey/.test(error.message)) return "ok"; // already synced
    if (isNetworkError(error)) return "retry";
    return { drop: error.message };
  } catch (e) {
    return isNetworkError(e) ? "retry" : { drop: String((e as Error).message) };
  }
}

let syncing: Promise<{ synced: number; failed: Array<{ op: QueuedOp; error: string }> }> | null = null;

/** Flush the queue in creation order. Safe to call concurrently (single flight). */
export function syncQueue() {
  if (syncing) return syncing;
  syncing = (async () => {
    const d = await db();
    const ops = ((await d.getAll("ops")) as QueuedOp[]).sort((a, b) => a.created_at.localeCompare(b.created_at));
    let synced = 0;
    const failed: Array<{ op: QueuedOp; error: string }> = [];
    for (const op of ops) {
      const r = await run(op);
      if (r === "ok") {
        await d.delete("ops", op.id);
        synced++;
      } else if (r === "retry") {
        await d.put("ops", { ...op, attempts: op.attempts + 1 });
        break; // still offline; keep order
      } else {
        await d.delete("ops", op.id);
        failed.push({ op, error: r.drop });
      }
      await emit();
    }
    return { synced, failed };
  })().finally(() => {
    syncing = null;
    void emit();
  });
  return syncing;
}

// ---------------------------------------------------------------- read cache (offline Today)
export async function cacheSet(key: string, value: unknown) {
  try {
    await (await db()).put("cache", { value, at: new Date().toISOString() }, key);
  } catch {
    /* storage unavailable (private mode) */
  }
}
export async function cacheGet<T>(key: string): Promise<{ value: T; at: string } | null> {
  try {
    return ((await (await db()).get("cache", key)) as { value: T; at: string }) ?? null;
  } catch {
    return null;
  }
}
