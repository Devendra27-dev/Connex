import { describe, expect, it } from "vitest";
import { suggestMapping, parseDelimited, parseDateCell, parseBudgetCell, parsePropertyType, parseBhk, prepareRows, autoValueMaps, markDbDuplicates, toCommitRows, summarise, type RefData } from "@/lib/import";
import { makeMessyRows, MESSY_HEADERS } from "../fixtures/make-messy";

const ref: RefData = {
  sources: [{ id: "s99", name: "99acres" }, { id: "smb", name: "MagicBricks" }, { id: "swi", name: "Walk-in" }, { id: "sref", name: "Referral" }],
  stages: [{ id: "st-new", key: "new", label: "New", kind: "open" }, { id: "st-c", key: "contacted", label: "Contacted", kind: "open" }, { id: "st-sv", key: "site_visit", label: "Site Visit", kind: "open" }, { id: "st-n", key: "negotiation", label: "Negotiation", kind: "open" }, { id: "st-w", key: "won", label: "Closed — Won", kind: "won" }, { id: "st-l", key: "lost", label: "Closed — Lost", kind: "lost" }],
  members: [{ user_id: "u1", name: "Ravi Patil", email: "ravi@x.test" }],
  locations: [{ id: "l1", name: "Gangapur Road" }, { id: "l2", name: "College Road" }, { id: "l3", name: "Indira Nagar" }, { id: "l4", name: "Pathardi Phata" }],
};

describe("mapping suggestions", () => {
  it("maps common sheet headers (≥90% on sample)", () => {
    const m = suggestMapping(MESSY_HEADERS);
    expect(m).toMatchObject({ name: 0, phone: 1, email: 2, source: 3, budget: 4, location: 5, property_type: 6, stage: 7, created_at: 8, notes: 9 });
    const m2 = suggestMapping(["Name", "Phone", "Alternate Phone", "Budget Min", "Budget Max", "Agent", "Created On", "Locality", "BHK"]);
    expect(m2).toMatchObject({ name: 0, phone: 1, alt_phone: 2, budget_min: 3, budget_max: 4, owner: 5, created_at: 6, location: 7, bhk: 8 });
  });
});

describe("cell parsers", () => {
  it("dates: Excel serials, dd/mm/yyyy, ISO", () => {
    expect(parseDateCell("46000")).toBe("2025-12-08T18:30:00.000Z"); // 9 Dec 2025 00:00 IST
    expect(parseDateCell("12/11/2026")).toBe("2026-11-12T06:30:00.000Z");
    expect(parseDateCell("5-11-26")).toBe("2026-11-05T06:30:00.000Z");
    expect(parseDateCell("2026-10-05")).toBe("2026-10-05T12:00:00.000Z");
    expect(parseDateCell("not a date")).toBeNull();
    expect(parseDateCell("31/13/2026")).toBeNull();
  });
  it("budgets incl. ranges", () => {
    expect(parseBudgetCell("₹75L")).toEqual({ min: null, max: 7_500_000_00 });
    expect(parseBudgetCell("60-75L")).toEqual({ min: 6_000_000_00, max: 7_500_000_00 });
    expect(parseBudgetCell("1.2 Cr")).toEqual({ min: null, max: 12_000_000_00 });
    expect(parseBudgetCell(8500000)).toEqual({ min: null, max: 8_500_000_00 });
    expect(parseBudgetCell("call me").error).toBeTruthy();
  });
  it("types & bhk", () => {
    expect(parsePropertyType("2 BHK Flat")).toBe("apartment");
    expect(parsePropertyType("Shop")).toBe("commercial_shop");
    expect(parsePropertyType("Row house")).toBe("independent_house");
    expect(parseBhk("3BHK apartment")).toBe("3");
    expect(parseBhk("4.5 bhk")).toBe("4+");
    expect(parseBhk("Office")).toBeNull();
  });
  it("pasted sheets (tabs) and quoted CSV", () => {
    expect(parseDelimited("Name\tPhone\nAsha\t98765 43210\n")).toEqual([["Name", "Phone"], ["Asha", "98765 43210"]]);
    expect(parseDelimited('a,b\n"x, y","he said ""hi"""\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"']]);
  });
});

describe("messy 3,000-row fixture", () => {
  const { headers, rows, expected } = makeMessyRows(3000);
  const m = suggestMapping(headers);
  const maps = autoValueMaps(rows, m, ref);
  const prepared = prepareRows(rows, headers, m, maps, ref, { defaultOwnerId: "u1" });
  it("finds exactly the invalid rows and in-file duplicates", () => {
    expect(prepared.filter((r) => r.errors.some((e) => e === "Missing name")).length).toBe(expected.invalidName);
    expect(prepared.filter((r) => r.errors.some((e) => e.startsWith("Phone"))).length).toBe(expected.invalidPhone);
    expect(prepared.filter((r) => r.dup?.kind === "file").length).toBe(expected.fileDups);
  });
  it("normalises phones, budgets, sources, locations", () => {
    const ok = prepared.filter((r) => !r.errors.length);
    expect(ok.every((r) => /^\+91[6-9]\d{9}$/.test(r.phone_e164!))).toBe(true);
    expect(maps.source["magicbricks"]).toBe("smb");
    expect(maps.source["walk in"]).toBe("swi");
    expect(maps.location["gangapur rd"]).toBe("l1");
    expect(ok.some((r) => r.location_ids.length === 2)).toBe(true);
    expect(ok.find((r) => r.raw["Budget"] === "60-75L")?.budget_min).toBe(6_000_000_00);
  });
  it("DB duplicates + policies produce consistent counts", () => {
    const firstValid = prepared.find((r) => !r.errors.length && !r.dup)!;
    markDbDuplicates(prepared, [{ id: "lead-x", name: "Existing", phone_e164: firstValid.phone_e164! }]);
    const s = summarise(prepared, { db: "skip", file: "skip" });
    expect(s.dbDup).toBe(1);
    expect(s.toCreate + s.toSkip + s.toMerge + s.invalid).toBe(3000);
    const commit = toCommitRows(prepared, { db: "merge", file: "skip" });
    expect(commit.filter((c) => c.action === "merge")).toHaveLength(1);
    expect(commit.filter((c) => c.action === "skip")).toHaveLength(expected.fileDups);
    expect(commit).toHaveLength(3000 - expected.invalidName - expected.invalidPhone);
  });
});
