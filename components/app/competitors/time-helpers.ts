import { parseDateCell } from "@/lib/import";
export { ageInDays, formatCalendarDate, formatDate, freshness, todayYmd } from "@/lib/time";

/** Calendar date (yyyy-mm-dd) from a spreadsheet cell, or null. */
export function parseDateCellSafe(v: string): string | null {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const iso = parseDateCell(v);
  if (!iso) return null;
  // parseDateCell returns the IST instant; take the IST calendar date
  return new Date(new Date(iso).getTime() + 330 * 60e3).toISOString().slice(0, 10);
}
