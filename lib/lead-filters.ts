// URL <-> search_leads filter mapping. The URL is the source of truth so filtered views are shareable.
export type LeadFilter = {
  q?: string;
  view?: string;
  stage_ids?: string[];
  owner?: string;
  source_ids?: string[];
  hot?: boolean;
  location_ids?: string[];
  property_types?: string[];
  budget_min?: number;
  budget_max?: number;
  created_from?: string;
  created_to?: string;
  last_contact_from?: string;
  last_contact_to?: string;
  consent?: string[];
  has_followup?: boolean;
  tags?: string[];
};

export const PRESET_VIEWS = [
  { key: "all", label: "All leads", filter: {} },
  { key: "mine", label: "My leads", filter: { owner: "me" } },
  { key: "active", label: "Active", filter: { view: "active" } },
  { key: "hot", label: "Hot", filter: { view: "hot" } },
  { key: "not_contacted", label: "Not contacted", filter: { view: "not_contacted" } },
  { key: "visit_week", label: "Site visit this week", filter: { view: "visit_week" } },
  { key: "dormant", label: "Dormant", filter: { view: "dormant" } },
  { key: "created_week", label: "Created this week", filter: { view: "created_week" } },
] as const satisfies ReadonlyArray<{ key: string; label: string; filter: LeadFilter }>;

const LIST_KEYS = { stage: "stage_ids", source: "source_ids", loc: "location_ids", type: "property_types", consent: "consent", tag: "tags" } as const;
const SCALAR = { q: "q", owner: "owner", cfrom: "created_from", cto: "created_to", lfrom: "last_contact_from", lto: "last_contact_to" } as const;

export function filterFromParams(sp: URLSearchParams): LeadFilter {
  const f: LeadFilter = {};
  const view = sp.get("view");
  if (view) {
    const preset = PRESET_VIEWS.find((p) => p.key === view);
    if (preset) Object.assign(f, preset.filter);
  }
  for (const [param, key] of Object.entries(LIST_KEYS)) {
    const v = sp.getAll(param).flatMap((x) => x.split(",")).filter(Boolean);
    if (v.length) (f as Record<string, unknown>)[key] = v;
  }
  for (const [param, key] of Object.entries(SCALAR)) {
    const v = sp.get(param);
    if (v) (f as Record<string, unknown>)[key] = v;
  }
  if (sp.get("hot") === "1") f.hot = true;
  if (sp.get("followup") === "1") f.has_followup = true;
  if (sp.get("followup") === "0") f.has_followup = false;
  const bmin = Number(sp.get("bmin"));
  const bmax = Number(sp.get("bmax"));
  if (bmin > 0) f.budget_min = bmin;
  if (bmax > 0) f.budget_max = bmax;
  return f;
}

/** Count of user-applied filters beyond the chosen view (for the "Filters (3)" badge). */
export function activeFilterCount(sp: URLSearchParams) {
  let n = 0;
  for (const p of [...Object.keys(LIST_KEYS), "owner", "cfrom", "cto", "lfrom", "lto", "hot", "followup", "bmin", "bmax"]) if (sp.get(p)) n++;
  return n;
}

export function setParam(sp: URLSearchParams, key: string, value: string | string[] | null | undefined) {
  const next = new URLSearchParams(sp);
  next.delete(key);
  if (Array.isArray(value)) value.filter(Boolean).forEach((v) => next.append(key, v));
  else if (value) next.set(key, value);
  next.delete("page");
  return next;
}

/** Convert a saved custom view's stored filters back to query params. */
export function paramsFromSaved(filters: Record<string, string | string[]>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) (Array.isArray(v) ? v : [v]).forEach((x) => sp.append(k, x));
  return sp;
}
export function savedFromParams(sp: URLSearchParams) {
  const out: Record<string, string | string[]> = {};
  for (const k of new Set(sp.keys())) {
    if (["page", "mode", "sort", "dir"].includes(k)) continue;
    const all = sp.getAll(k);
    out[k] = all.length > 1 ? all : all[0];
  }
  return out;
}
