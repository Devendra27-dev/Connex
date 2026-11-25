import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { percentile, median, summarise } from "@/lib/stats";
import { PERMISSIONS, can } from "@/lib/permissions";

describe("stats (percentile_cont semantics)", () => {
  it("median / quartiles", () => {
    expect(median([1, 3, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(percentile([10, 20, 30, 40], 0.25)).toBeCloseTo(17.5);
    expect(percentile([10, 20, 30, 40], 0.75)).toBeCloseTo(32.5);
    expect(summarise([])).toMatchObject({ n: 0, median: null });
    expect(summarise([5, 1, 9])).toMatchObject({ n: 3, low: 1, high: 9, median: 5 });
  });
});

describe("permissions matrix", () => {
  it("matches the SQL migration exactly", () => {
    const sql = fs.readFileSync("supabase/migrations/20261125000003_logic.sql", "utf8");
    const block = sql.slice(sql.indexOf("insert into public.role_permissions"), sql.indexOf(";", sql.indexOf("insert into public.role_permissions")));
    const rows = [...block.matchAll(/\('(\w+)','(\w+)','(\w+)','(\w+)'\)/g)].map((m) => `${m[1]}:${m[2]}.${m[3]}:${m[4]}`).sort();
    const ts = Object.entries(PERMISSIONS).flatMap(([role, perms]) => Object.entries(perms).map(([p, s]) => `${role}:${p}:${s}`)).sort();
    expect(ts).toEqual(rows);
  });
  it("agent limits", () => {
    expect(can("agent", "leads.export")).toBe(false);
    expect(can("agent", "reports.team")).toBe(false);
    expect(can("manager", "settings.update")).toBe(false);
    expect(can("manager", "import.create")).toBe(true);
    expect(can("owner", "audit.view")).toBe(true);
    expect(can(null, "leads.view")).toBe(false);
  });
});
