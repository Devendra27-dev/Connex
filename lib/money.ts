// Money is stored as integer minor units (paise / cents / pence) + ISO currency.
export type Currency = "INR" | "USD" | "GBP";

const SYMBOL: Record<Currency, string> = { INR: "₹", USD: "$", GBP: "£" };
const LAKH = 100_000;
const CRORE = 10_000_000;

function trim(n: number, maxDecimals = 2): string {
  const s = n.toFixed(maxDecimals);
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

/** Indian digit grouping: 950000 -> "9,50,000". */
export function groupIndian(intPart: string): string {
  const neg = intPart.startsWith("-");
  const s = neg ? intPart.slice(1) : intPart;
  if (s.length <= 3) return (neg ? "-" : "") + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (neg ? "-" : "") + rest + "," + last3;
}

/**
 * Compact display. INR: ₹48 L, ₹82.5 L, ₹1.35 Cr; under ₹1 L uses Indian grouping (₹95,000).
 * USD/GBP: $1.2M, £850K, $950.
 */
export function formatMoney(minor: number | bigint | null | undefined, currency: Currency | string = "INR"): string {
  if (minor === null || minor === undefined || minor === "" as unknown) return "—";
  const major = Number(minor) / 100;
  if (!Number.isFinite(major)) return "—";
  const cur = (currency as Currency) in SYMBOL ? (currency as Currency) : "INR";
  const sym = SYMBOL[cur];
  const sign = major < 0 ? "-" : "";
  const abs = Math.abs(major);
  if (cur === "INR") {
    if (abs >= CRORE) return `${sign}${sym}${trim(abs / CRORE)} Cr`;
    if (abs >= LAKH) return `${sign}${sym}${trim(abs / LAKH)} L`;
    return `${sign}${sym}${groupIndian(Math.round(abs).toString())}`;
  }
  if (abs >= 1_000_000) return `${sign}${sym}${trim(abs / 1_000_000)}M`;
  if (abs >= 10_000) return `${sign}${sym}${trim(abs / 1_000)}K`;
  return `${sign}${sym}${Math.round(abs).toLocaleString("en-US")}`;
}

/** Exact display with grouping: ₹9,50,000 / $1,200,000. */
export function formatMoneyExact(minor: number | bigint | null | undefined, currency: Currency | string = "INR"): string {
  if (minor === null || minor === undefined) return "—";
  const major = Math.round(Number(minor) / 100);
  const cur = (currency as Currency) in SYMBOL ? (currency as Currency) : "INR";
  if (cur === "INR") return `${SYMBOL.INR}${groupIndian(major.toString())}`;
  return `${SYMBOL[cur]}${major.toLocaleString("en-US")}`;
}

export type ParseResult = { ok: true; minor: number } | { ok: false; error: string };

const UNIT_MULTIPLIERS: Array<[RegExp, number]> = [
  [/^(cr|crs|crore|crores)$/, CRORE],
  [/^(l|lac|lacs|lakh|lakhs|lk)$/, LAKH],
  [/^(k|thousand)$/, 1_000],
  [/^(m|mn|million)$/, 1_000_000],
];

/**
 * Accepts: 75L, 75 lakh, 1.2cr, 1.2 Cr, 7500000, 7,500,000, 75,00,000, ₹75 L, $1.2m, 250k.
 * Returns integer minor units. Rejects negatives, NaN and junk with an inline-friendly message.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept for API symmetry (units are currency-agnostic)
export function parseMoneyInput(input: string | null | undefined, _currency: Currency | string = "INR"): ParseResult {
  const raw = (input ?? "").trim();
  if (!raw) return { ok: false, error: "Enter an amount" };
  if (/^-|^\(.*\)$|−/.test(raw)) return { ok: false, error: "Amount cannot be negative" };
  const s = raw.toLowerCase().replace(/[₹$£]|rs\.?|inr|usd|gbp/g, "").replace(/\s+/g, " ").trim();
  const m = s.match(/^([0-9][0-9,]*(?:\.[0-9]+)?|\.[0-9]+)\s*([a-z]*)$/);
  if (!m) return { ok: false, error: "Use a number like 75L, 1.2 Cr or 7500000" };
  const numStr = m[1].replace(/,/g, "");
  const unit = m[2];
  const n = Number(numStr);
  if (!Number.isFinite(n)) return { ok: false, error: "Not a valid number" };
  let mult = 1;
  if (unit) {
    const found = UNIT_MULTIPLIERS.find(([re]) => re.test(unit));
    if (!found) return { ok: false, error: `Unknown unit "${unit}" — use L, Cr, K or M` };
    mult = found[1];
  }
  const major = n * mult;
  if (major <= 0) return { ok: false, error: "Amount must be more than zero" };
  if (major > 1e13) return { ok: false, error: "Amount is too large" };
  return { ok: true, minor: Math.round(major * 100) };
}

/** Convert major-unit numbers (e.g. 4800000 rupees) to minor units. */
export const toMinor = (major: number) => Math.round(major * 100);
export const toMajor = (minor: number) => minor / 100;

export function pctDelta(value: number, base: number): number | null {
  if (!base) return null;
  return ((value - base) / base) * 100;
}

export function pricePerSqft(priceMinor: number, areaSqft: number | null | undefined): number | null {
  if (!areaSqft || areaSqft <= 0) return null;
  return Math.round(priceMinor / areaSqft);
}
