import { summarise } from "./stats";

export type EvidenceRow = {
  id: string; agency: string; location: string; property_type: string; bhk: string | null; area_sqft: number | null;
  price: number; currency: string; observed_at: string; source_type: string; source_note: string | null;
};

/** Low / median / high of the rows the agent kept, plus our quote's distance from the median. */
export function quoteStats(rows: EvidenceRow[], included: Set<string>, quoted: number | null) {
  const prices = rows.filter((r) => included.has(r.id)).map((r) => r.price);
  const s = summarise(prices);
  const median = s.median === null ? null : Math.round(s.median);
  const deltaPct = quoted && median ? ((quoted - median) / median) * 100 : null;
  return { n: s.n, low: s.low, high: s.high, median, deltaPct };
}

export function deltaLabel(pct: number | null) {
  if (pct === null) return "—";
  const r = Math.round(pct * 10) / 10;
  if (r === 0) return "at the median";
  return `${Math.abs(r)}% ${r > 0 ? "above" : "below"} median`;
}

export const QUOTE_DISCLAIMER = "Based on market observations entered by the brokerage; not a valuation or guarantee.";
