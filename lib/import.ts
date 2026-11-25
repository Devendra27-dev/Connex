// Pure import pipeline (no DOM, no network) so it is unit-testable and reusable from scripts.
import { normalisePhone } from "./phone";
import { parseMoneyInput } from "./money";

export const MAX_ROWS = 5000;
export const MAX_BYTES = 10 * 1024 * 1024;

export const LEAD_FIELDS = [
  { key: "name", label: "Name", required: true },
  { key: "phone", label: "Phone", required: true },
  { key: "alt_phone", label: "Alternate phone" },
  { key: "email", label: "Email" },
  { key: "source", label: "Source" },
  { key: "budget", label: "Budget (single value)" },
  { key: "budget_min", label: "Budget min" },
  { key: "budget_max", label: "Budget max" },
  { key: "location", label: "Location / pocket" },
  { key: "property_type", label: "Property type" },
  { key: "bhk", label: "BHK" },
  { key: "stage", label: "Stage" },
  { key: "owner", label: "Owner (name or email)" },
  { key: "created_at", label: "Date (enquiry date)" },
  { key: "notes", label: "Notes" },
] as const;
export type LeadFieldKey = (typeof LEAD_FIELDS)[number]["key"];
export type Mapping = Partial<Record<LeadFieldKey, number>>; // field -> column index

const SYNONYMS: Record<LeadFieldKey, RegExp> = {
  name: /^(full\s*)?name$|^(client|customer|lead|buyer|contact)(\s*name)?$|^naam$/i,
  phone: /^(phone|mobile|mob|cell|contact|whatsapp)(\s*(no|number|#|num))?\.?$|^ph(one)?\s*no\.?$|^number$/i,
  alt_phone: /^(alt(ernate)?|other|second(ary)?|2nd)\s*(phone|mobile|number|no)/i,
  email: /e-?mail/i,
  source: /^(lead\s*)?source|^(channel|portal|medium|from)$/i,
  budget: /^budget$|^price$|^amount$|^budget\s*\(.*\)$/i,
  budget_min: /^(budget\s*)?min(imum)?(\s*budget)?$|^budget\s*from$/i,
  budget_max: /^(budget\s*)?max(imum)?(\s*budget)?$|^budget\s*to$/i,
  location: /^(preferred\s*)?(location|locality|area|pocket|micro[-\s]?location|area\s*preference)s?$/i,
  property_type: /^(property\s*)?type$|^requirement$|^property$/i,
  bhk: /^bhk$|^config(uration)?$|^bedrooms?$/i,
  stage: /^(stage|status|lead\s*status)$/i,
  owner: /^(owner|agent|assigned(\s*to)?|sales\s*person|executive)$/i,
  created_at: /^(date|created(\s*(at|on|date))?|enquiry\s*date|lead\s*date|received(\s*on)?)$/i,
  notes: /^(notes?|remarks?|comments?|message|requirement\s*details|description)$/i,
};

export function suggestMapping(headers: string[]): Mapping {
  const m: Mapping = {};
  const used = new Set<number>();
  // order matters: specific fields before generic ones
  const order: LeadFieldKey[] = ["alt_phone", "budget_min", "budget_max", "email", "name", "phone", "source", "budget", "location", "property_type", "bhk", "stage", "owner", "created_at", "notes"];
  for (const f of order) {
    const idx = headers.findIndex((h, i) => !used.has(i) && SYNONYMS[f].test(String(h ?? "").trim()));
    if (idx >= 0) { m[f] = idx; used.add(idx); }
  }
  return m;
}

/** Split pasted Google Sheets / Excel text (tab-separated) or CSV-ish text into rows. */
export function parseDelimited(text: string): string[][] {
  const delim = text.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

// ---------------------------------------------------------------- value normalisers
/** Excel serial (days since 1899-12-30), Date objects, ISO, dd/mm/yyyy, dd-mm-yy, "12 Nov 2026". Returns ISO or null. */
export function parseDateCell(v: unknown, tzOffsetMinutes = 330): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString();
  const s = String(v).trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial < 20000 || serial > 80000) return null;
    const ms = Math.round((serial - 25569) * 86400e3); // to Unix epoch; Excel stores local wall time
    return new Date(ms - tzOffsetMinutes * 60e3).toISOString();
  }
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) {
    const d = +m[1], mo = +m[2];
    let y = +m[3];
    if (y < 100) y += 2000;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const ms = Date.UTC(y, mo - 1, d, m[4] ? +m[4] : 12, m[5] ? +m[5] : 0) - tzOffsetMinutes * 60e3;
    return new Date(ms).toISOString();
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const t = Date.parse(s.length === 10 ? `${s}T12:00:00Z` : s);
    return isNaN(t) ? null : new Date(t).toISOString();
  }
  const t = Date.parse(s);
  return isNaN(t) ? null : new Date(t).toISOString();
}

export function parseBudgetCell(v: unknown): { min: number | null; max: number | null; error?: string } {
  if (v === null || v === undefined || String(v).trim() === "") return { min: null, max: null };
  const s = String(v).trim();
  const parts = s.split(/\s*(?:-|–|to)\s*/i).filter(Boolean);
  if (parts.length === 2) {
    // "60-75L": unit on the right applies to both sides
    const unit = parts[1].match(/[a-z]+\s*$/i)?.[0] ?? "";
    const a = parseMoneyInput(/[a-z]/i.test(parts[0]) ? parts[0] : parts[0] + unit);
    const b = parseMoneyInput(parts[1]);
    if (a.ok && b.ok) return { min: Math.min(a.minor, b.minor), max: Math.max(a.minor, b.minor) };
    return { min: null, max: null, error: `Budget "${s}" not understood` };
  }
  const r = parseMoneyInput(typeof v === "number" ? String(v) : s);
  return r.ok ? { min: null, max: r.minor } : { min: null, max: null, error: `Budget "${s}" not understood` };
}

const PTYPE: Array<[RegExp, string]> = [
  [/shop|showroom|retail/i, "commercial_shop"],
  [/office|commercial/i, "commercial_office"],
  [/plot|land|na\s*plot/i, "plot"],
  [/villa|bungalow|row\s*house|independent|house/i, "independent_house"],
  [/flat|apartment|apt|bhk/i, "apartment"],
];
export function parsePropertyType(v: unknown) {
  const s = String(v ?? "").trim();
  if (!s) return null;
  return PTYPE.find(([re]) => re.test(s))?.[1] ?? "other";
}
export function parseBhk(v: unknown) {
  const m = String(v ?? "").match(/(\d(?:\.5)?)\s*\+?/);
  if (!m) return null;
  const n = Number(m[1]);
  if (n >= 4.5 || /\+/.test(String(v))) return n >= 4 ? "4+" : String(n);
  return ["1", "1.5", "2", "2.5", "3", "3.5", "4"].includes(String(n)) ? String(n) : null;
}

// ---------------------------------------------------------------- row building
export type RefData = {
  sources: Array<{ id: string; name: string }>;
  stages: Array<{ id: string; key: string; label: string; kind: string }>;
  members: Array<{ user_id: string; name: string; email: string }>;
  locations: Array<{ id: string; name: string }>;
};
export type ValueMaps = {
  source: Record<string, string>; // raw lower -> source id ("" = leave blank)
  stage: Record<string, string>;
  location: Record<string, string>;
};

export type PreparedRow = {
  row_number: number;
  raw: Record<string, unknown>;
  name: string;
  phone_e164: string | null;
  alt_phone_e164: string | null;
  email: string | null;
  source_id: string | null;
  stage_id: string | null;
  owner_id: string | null;
  budget_min: number | null;
  budget_max: number | null;
  location_ids: string[];
  property_type: string | null;
  bhk: string | null;
  created_at: string | null;
  notes: string | null;
  errors: string[];
  warnings: string[];
  dup: null | { kind: "file"; first_row: number } | { kind: "db"; lead_id: string; lead_name: string };
};

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();

export function distinctValues(rows: unknown[][], col: number | undefined) {
  if (col === undefined) return [];
  const set = new Map<string, string>();
  for (const r of rows) {
    const v = String(r[col] ?? "").trim();
    if (v) for (const part of v.split(/[,;/|]/).map((x) => x.trim()).filter(Boolean)) set.set(part.toLowerCase(), part);
  }
  return [...set.values()];
}

/** Auto-map raw values (e.g. "magicbricks") to existing ids by case-insensitive name/label/key. */
export function autoValueMaps(rows: unknown[][], m: Mapping, ref: RefData): ValueMaps {
  const maps: ValueMaps = { source: {}, stage: {}, location: {} };
  for (const v of distinctValues(rows, m.source)) {
    const hit = ref.sources.find((s) => norm(s.name) === norm(v) || norm(s.name).replace(/\W/g, "") === norm(v).replace(/\W/g, ""));
    if (hit) maps.source[norm(v)] = hit.id;
  }
  for (const v of distinctValues(rows, m.stage)) {
    const n = norm(v).replace(/[^a-z]/g, "");
    const hit = ref.stages.find((s) => norm(s.label).replace(/[^a-z]/g, "") === n || s.key.replace(/_/g, "") === n
      || (n === "won" || n === "closed" || n === "booked" ? s.kind === "won" : false) || (n === "lost" ? s.kind === "lost" : false)
      || (n === "followup" || n === "inprogress" ? s.key === "contacted" : false) || (n === "visit" || n === "sitevisit" ? s.key === "site_visit" : false));
    if (hit) maps.stage[norm(v)] = hit.id;
  }
  for (const v of distinctValues(rows, m.location)) {
    const hit = ref.locations.find((l) => norm(l.name) === norm(v) || norm(l.name).replace(/\s*(road|rd\.?)$/, "") === norm(v).replace(/\s*(road|rd\.?)$/, ""));
    if (hit) maps.location[norm(v)] = hit.id;
  }
  return maps;
}

export function prepareRows(
  rows: unknown[][],
  headers: string[],
  m: Mapping,
  maps: ValueMaps,
  ref: RefData,
  opts: { defaultCountry?: string; defaultOwnerId?: string | null; tzOffsetMinutes?: number } = {},
): PreparedRow[] {
  const cell = (r: unknown[], f: LeadFieldKey) => (m[f] === undefined ? undefined : r[m[f]!]);
  const seen = new Map<string, number>();
  return rows.map((r, i) => {
    const row_number = i + 2; // header is row 1
    const errors: string[] = [];
    const warnings: string[] = [];
    const raw: Record<string, unknown> = {};
    headers.forEach((h, idx) => (raw[h || `col${idx + 1}`] = r[idx] ?? ""));
    const name = String(cell(r, "name") ?? "").replace(/\s+/g, " ").trim();
    if (name.length < 2) errors.push("Missing name");
    else if (name.length > 80) errors.push("Name longer than 80 characters");
    const ph = normalisePhone(String(cell(r, "phone") ?? ""), (opts.defaultCountry ?? "IN") as never);
    if (!ph.ok) errors.push(`Phone: ${ph.error}`);
    const altRaw = String(cell(r, "alt_phone") ?? "").trim();
    const alt = altRaw ? normalisePhone(altRaw, (opts.defaultCountry ?? "IN") as never) : null;
    if (alt && !alt.ok) warnings.push("Alternate phone ignored (invalid)");
    const emailRaw = String(cell(r, "email") ?? "").trim().toLowerCase();
    const email = emailRaw && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailRaw) ? emailRaw : null;
    if (emailRaw && !email) warnings.push("Email ignored (invalid)");

    let budget_min: number | null = null;
    let budget_max: number | null = null;
    if (m.budget !== undefined) {
      const b = parseBudgetCell(cell(r, "budget"));
      if (b.error) warnings.push(b.error); else { budget_min = b.min; budget_max = b.max; }
    }
    if (m.budget_min !== undefined) { const b = parseBudgetCell(cell(r, "budget_min")); if (b.error) warnings.push(b.error); else budget_min = b.max; }
    if (m.budget_max !== undefined) { const b = parseBudgetCell(cell(r, "budget_max")); if (b.error) warnings.push(b.error); else budget_max = b.max; }
    if (budget_min && budget_max && budget_min > budget_max) [budget_min, budget_max] = [budget_max, budget_min];

    const srcRaw = norm(cell(r, "source"));
    const source_id = srcRaw ? maps.source[srcRaw] ?? null : null;
    if (srcRaw && maps.source[srcRaw] === undefined) warnings.push(`Unknown source "${cell(r, "source")}"`);
    const stRaw = norm(cell(r, "stage"));
    let stage_id = stRaw ? maps.stage[stRaw] ?? null : null;
    if (stRaw && maps.stage[stRaw] === undefined) warnings.push(`Unknown stage "${cell(r, "stage")}" — imported as New`);
    const stage = ref.stages.find((s) => s.id === stage_id);
    if (stage?.kind === "won") { warnings.push("Won leads are imported as Negotiation (closing details are required for Won)"); stage_id = ref.stages.find((s) => s.key === "negotiation")?.id ?? null; }

    const locs = String(cell(r, "location") ?? "").split(/[,;/|]/).map((x) => norm(x)).filter(Boolean);
    const location_ids = [...new Set(locs.map((l) => maps.location[l]).filter(Boolean))];
    const ownerRaw = norm(cell(r, "owner"));
    const owner = ownerRaw ? ref.members.find((mm) => norm(mm.email) === ownerRaw || norm(mm.name) === ownerRaw || norm(mm.name).split(" ")[0] === ownerRaw) : null;
    if (ownerRaw && !owner) warnings.push(`Owner "${cell(r, "owner")}" not found — assigned to default`);
    const createdRaw = cell(r, "created_at");
    const created_at = createdRaw !== undefined && String(createdRaw).trim() ? parseDateCell(createdRaw, opts.tzOffsetMinutes ?? 330) : null;
    if (createdRaw !== undefined && String(createdRaw).trim() && !created_at) warnings.push(`Date "${createdRaw}" not understood — using today`);
    const created_ok = created_at && new Date(created_at).getTime() <= Date.now() + 86400e3 ? created_at : null;

    const phone_e164 = ph.ok ? ph.e164 : null;
    let dup: PreparedRow["dup"] = null;
    if (phone_e164) {
      if (seen.has(phone_e164)) dup = { kind: "file", first_row: seen.get(phone_e164)! };
      else seen.set(phone_e164, row_number);
    }
    return {
      row_number, raw, name, phone_e164, alt_phone_e164: alt && alt.ok ? alt.e164 : null, email, source_id, stage_id,
      owner_id: owner?.user_id ?? opts.defaultOwnerId ?? null, budget_min, budget_max, location_ids,
      property_type: parsePropertyType(cell(r, "property_type")), bhk: parseBhk(cell(r, "bhk") ?? cell(r, "property_type")),
      created_at: created_ok, notes: String(cell(r, "notes") ?? "").trim().slice(0, 5000) || null, errors, warnings, dup,
    };
  });
}

export function markDbDuplicates(rows: PreparedRow[], existing: Array<{ id: string; name: string; phone_e164: string }>) {
  const byPhone = new Map(existing.map((e) => [e.phone_e164, e]));
  for (const r of rows) {
    if (r.phone_e164 && !r.dup && byPhone.has(r.phone_e164)) {
      const e = byPhone.get(r.phone_e164)!;
      r.dup = { kind: "db", lead_id: e.id, lead_name: e.name };
    }
  }
  return rows;
}

export type DupPolicy = "skip" | "merge" | "create";
/** Turn prepared rows into commit_import payload. Invalid rows are excluded (reported separately). */
export function toCommitRows(rows: PreparedRow[], policy: { db: DupPolicy; file: "skip" | "create" }) {
  return rows.filter((r) => r.errors.length === 0).map((r) => {
    let action: "create" | "merge" | "skip" = "create";
    let merge_target: string | null = null;
    let duplicate_of: string | null = null;
    if (r.dup?.kind === "db") {
      if (policy.db === "skip") action = "skip";
      else if (policy.db === "merge") { action = "merge"; merge_target = r.dup.lead_id; }
      else duplicate_of = r.dup.lead_id;
    } else if (r.dup?.kind === "file" && policy.file === "skip") action = "skip";
    return {
      row_number: r.row_number, action, merge_target, duplicate_of, name: r.name, phone_e164: r.phone_e164, email: r.email,
      source_id: r.source_id, stage_id: r.stage_id, owner_id: r.owner_id, budget_min: r.budget_min, budget_max: r.budget_max,
      location_ids: r.location_ids, notes: r.notes, property_type: r.property_type, bhk: r.bhk, created_at: r.created_at, raw: r.raw,
    };
  });
}

export function summarise(rows: PreparedRow[], policy: { db: DupPolicy; file: "skip" | "create" }) {
  const invalid = rows.filter((r) => r.errors.length).length;
  const valid = rows.filter((r) => !r.errors.length);
  const dbDup = valid.filter((r) => r.dup?.kind === "db").length;
  const fileDup = valid.filter((r) => r.dup?.kind === "file").length;
  const toSkip = (policy.db === "skip" ? dbDup : 0) + (policy.file === "skip" ? fileDup : 0);
  const toMerge = policy.db === "merge" ? dbDup : 0;
  return { total: rows.length, invalid, dbDup, fileDup, toCreate: valid.length - toSkip - toMerge, toMerge, toSkip, warnings: rows.filter((r) => r.warnings.length).length };
}
