// AC14 / AC37: messy 3,000-row import completes in < 2 min with correct counts; undo removes only that import.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, makeWorkspace, must, stageId, uid } from "./helpers";
import { autoValueMaps, markDbDuplicates, prepareRows, suggestMapping, summarise, toCommitRows, type RefData } from "@/lib/import";
import { makeMessyRows } from "../fixtures/make-messy";

let adminSb: SupabaseClient;
let W: Awaited<ReturnType<typeof makeWorkspace>>;

beforeAll(async () => {
  adminSb = await admin();
  W = await makeWorkspace(adminSb, "import");
  for (const name of ["Gangapur Road", "College Road", "Pathardi Phata", "Indira Nagar"]) must(await W.owner.from("locations").insert({ org_id: W.orgId, name }), "loc");
}, 120_000);
afterAll(async () => { if (W) await adminSb.rpc("admin_delete_demo_org", { p_org: W.orgId }); }, 120_000);

describe("import pipeline against the database", () => {
  it("imports a messy 3,000-row sheet in under 2 minutes, with correct counts and a working undo", async () => {
    const sb = W.owner;
    const { headers, rows, expected } = makeMessyRows(3000, 81000);
    // one pre-existing lead that the sheet also contains -> DB duplicate
    const m = suggestMapping(headers);
    const t0 = Date.now();
    const [stages, sources, locations] = await Promise.all([
      sb.from("pipeline_stages").select("id,key,label,kind").eq("org_id", W.orgId),
      sb.from("lead_sources").select("id,name").eq("org_id", W.orgId),
      sb.from("locations").select("id,name").eq("org_id", W.orgId),
    ]);
    const ref: RefData = { stages: stages.data!, sources: sources.data!, locations: locations.data!, members: [{ user_id: W.ownerId, name: "Owner import", email: W.email }] };
    const maps = autoValueMaps(rows, m, ref);
    const prepared = prepareRows(rows, headers, m, maps, ref, { defaultOwnerId: W.ownerId });
    const existingPhone = prepared.find((r) => !r.errors.length && !r.dup)!.phone_e164!;
    const existingId = uid();
    must(await sb.from("leads").insert({ id: existingId, org_id: W.orgId, name: "Already here", phone_e164: existingPhone, stage_id: await stageId(sb, W.orgId, "contacted"), owner_id: W.ownerId }), "existing");

    const phones = [...new Set(prepared.map((r) => r.phone_e164).filter(Boolean))] as string[];
    const existing: Array<{ id: string; name: string; phone_e164: string }> = [];
    for (let i = 0; i < phones.length; i += 300) {
      const { data } = await sb.from("leads").select("id,name,phone_e164").eq("org_id", W.orgId).is("deleted_at", null).in("phone_e164", phones.slice(i, i + 300));
      existing.push(...(data ?? []));
    }
    markDbDuplicates(prepared, existing);
    const policy = { db: "merge" as const, file: "skip" as const };
    const sum = summarise(prepared, policy);
    const commit = toCommitRows(prepared, policy);
    const [imp] = must(await sb.from("imports").insert({ org_id: W.orgId, created_by: W.ownerId, filename: "messy-3000.csv", mapping: m }).select("id"), "imp") as Array<{ id: string }>;
    let created = 0, merged = 0, skipped = 0, failed = 0;
    for (let i = 0; i < commit.length; i += 500) {
      const r = must(await sb.rpc("commit_import", { p_import_id: imp.id, p_rows: commit.slice(i, i + 500) }), "commit") as Record<string, number>;
      created += r.created; merged += r.merged; skipped += r.skipped; failed += r.failed;
    }
    must(await sb.rpc("finish_import", { p_import_id: imp.id, p_extra: { invalid: sum.invalid } }), "finish");
    const seconds = (Date.now() - t0) / 1000;
    console.log(`imported 3000 rows in ${seconds.toFixed(1)} s`, { created, merged, skipped, failed, invalid: sum.invalid });

    expect(seconds).toBeLessThan(120);
    expect(sum.invalid).toBe(expected.invalidName + expected.invalidPhone);
    expect(failed).toBe(0);
    expect(merged).toBe(1);
    expect(skipped).toBe(expected.fileDups);
    expect(created).toBe(3000 - sum.invalid - 1 - expected.fileDups);
    const n = await sb.from("leads").select("id", { count: "exact", head: true }).eq("import_id", imp.id).is("deleted_at", null);
    expect(n.count).toBe(created);
    const merge = must(await sb.from("leads").select("name,email").eq("id", existingId).single(), "merged") as { name: string; email: string | null };
    expect(merge.name).toBe("Already here"); // merge keeps the existing record

    // undo: soft-deletes exactly the rows created by this import, nothing else
    const undone = must(await sb.rpc("undo_import", { p_import_id: imp.id }), "undo") as number;
    expect(undone).toBe(created);
    const left = await sb.from("leads").select("id", { count: "exact", head: true }).eq("org_id", W.orgId).is("deleted_at", null);
    expect(left.count).toBe(1);
    expect((await sb.rpc("undo_import", { p_import_id: imp.id })).error?.message).toMatch(/Already undone/);
  });
});
