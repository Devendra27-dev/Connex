import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";

export const DEFAULT_TZ = "Asia/Kolkata";

type D = Date | string | number;
const d = (x: D) => (x instanceof Date ? x : new Date(x));

export function formatDateTime(x: D | null | undefined, tz = DEFAULT_TZ) {
  if (!x) return "—";
  return formatInTimeZone(d(x), tz, "d MMM yyyy, h:mm a");
}
export function formatDate(x: D | null | undefined, tz = DEFAULT_TZ) {
  if (!x) return "—";
  return formatInTimeZone(d(x), tz, "d MMM yyyy");
}
export function formatTime(x: D | null | undefined, tz = DEFAULT_TZ) {
  if (!x) return "—";
  return formatInTimeZone(d(x), tz, "h:mm a");
}
/** Date-only values (e.g. rival observed_at "2026-11-20") are calendar dates, never shifted by tz. */
export function formatCalendarDate(ymd: string | null | undefined) {
  if (!ymd) return "—";
  const [y, m, day] = ymd.slice(0, 10).split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${day} ${months[m - 1]} ${y}`;
}

/** "3 h 20 m", "2 d 4 h", "45 m" */
export function formatDuration(ms: number) {
  const abs = Math.abs(ms);
  const mins = Math.floor(abs / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (days > 0) return hours ? `${days} d ${hours} h` : `${days} d`;
  if (hours > 0) return m ? `${hours} h ${m} m` : `${hours} h`;
  return `${Math.max(m, 0)} m`;
}

/** "just now", "12 m ago", "3 h ago", "3 d ago", "5 w ago", or a date. */
export function formatRelative(x: D | null | undefined, now: Date = new Date(), tz = DEFAULT_TZ) {
  if (!x) return "never";
  const diff = now.getTime() - d(x).getTime();
  if (diff < 0) return `in ${formatDuration(-diff)}`;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 28) return `${days} d ago`;
  return formatDate(x, tz);
}

/** Age in whole days between a calendar date (yyyy-mm-dd) and "today" in tz. */
export function ageInDays(ymd: string, now: Date = new Date(), tz = DEFAULT_TZ) {
  const today = formatInTimeZone(now, tz, "yyyy-MM-dd");
  const a = Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
  const b = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export type Freshness = "fresh" | "aging" | "stale";
/** ≤7 d normal, 8–30 d amber, >30 d grey/stale (excluded from bands & matching by default). */
export function freshness(observedYmd: string, now: Date = new Date(), tz = DEFAULT_TZ): Freshness {
  const age = ageInDays(observedYmd, now, tz);
  if (age <= 7) return "fresh";
  if (age <= 30) return "aging";
  return "stale";
}

export function todayYmd(tz = DEFAULT_TZ, now: Date = new Date()) {
  return formatInTimeZone(now, tz, "yyyy-MM-dd");
}

/** Start of the local day in tz, as a UTC Date. */
export function startOfDayInTz(now: Date, tz = DEFAULT_TZ) {
  const ymd = formatInTimeZone(now, tz, "yyyy-MM-dd");
  return fromZonedTime(`${ymd}T00:00:00`, tz);
}

/** Local wall-clock time "yyyy-MM-ddTHH:mm" in tz -> UTC Date. */
export function zonedLocalToUtc(local: string, tz = DEFAULT_TZ) {
  return fromZonedTime(local, tz);
}
export function utcToZonedLocalInput(x: D, tz = DEFAULT_TZ) {
  return formatInTimeZone(d(x), tz, "yyyy-MM-dd'T'HH:mm");
}
export { toZonedTime };

// ---------------------------------------------------------------- SLA / dormant (mirror SQL in lead_ids_matching)
export type SlaInput = {
  created_at: string;
  last_contacted_at: string | null;
  stage_kind: string;
  is_invalid?: boolean;
};
export type SlaSettings = { sla_hours: number; no_contact_days: number; dormant_days: number };
export const DEFAULT_SLA: SlaSettings = { sla_hours: 2, no_contact_days: 7, dormant_days: 30 };

export function slaDueAt(createdAt: D, slaHours: number) {
  return new Date(d(createdAt).getTime() + slaHours * 3_600_000);
}

/** Overdue for first contact, or gone quiet for longer than no_contact_days. */
export function isNotContacted(l: SlaInput, s: SlaSettings = DEFAULT_SLA, now = new Date()) {
  if (l.stage_kind !== "open" || l.is_invalid) return false;
  if (!l.last_contacted_at) return now.getTime() - d(l.created_at).getTime() > s.sla_hours * 3_600_000;
  return now.getTime() - d(l.last_contacted_at).getTime() > s.no_contact_days * 86_400_000;
}

export function isAwaitingFirstContact(l: SlaInput, s: SlaSettings = DEFAULT_SLA, now = new Date()) {
  return l.stage_kind === "open" && !l.is_invalid && !l.last_contacted_at && now.getTime() - d(l.created_at).getTime() <= s.sla_hours * 3_600_000;
}

export function isDormantCandidate(l: SlaInput, s: SlaSettings = DEFAULT_SLA, now = new Date()) {
  if (l.stage_kind === "dormant") return true;
  if (l.stage_kind !== "open") return false;
  const ref = d(l.last_contacted_at ?? l.created_at).getTime();
  return now.getTime() - ref > s.dormant_days * 86_400_000;
}

/** Chip text for the Today screen: "Overdue 3 h 20 m" / "Due in 45 m" / "Quiet 9 d". */
export function slaChip(l: SlaInput, s: SlaSettings = DEFAULT_SLA, now = new Date()): { text: string; tone: "red" | "neutral" } {
  if (!l.last_contacted_at) {
    const due = slaDueAt(l.created_at, s.sla_hours).getTime();
    if (now.getTime() > due) return { text: `Overdue ${formatDuration(now.getTime() - due)}`, tone: "red" };
    return { text: `Due in ${formatDuration(due - now.getTime())}`, tone: "neutral" };
  }
  return { text: `Quiet ${formatDuration(now.getTime() - d(l.last_contacted_at).getTime())}`, tone: "red" };
}

// quick follow-up chips
export function followupPresets(now: Date, tz = DEFAULT_TZ) {
  const ymd = (offsetDays: number) => {
    const t = new Date(now.getTime() + offsetDays * 86_400_000);
    return formatInTimeZone(t, tz, "yyyy-MM-dd");
  };
  return [
    { key: "1h", label: "In 1 h", at: new Date(now.getTime() + 3_600_000) },
    { key: "tomorrow", label: "Tomorrow 10 am", at: fromZonedTime(`${ymd(1)}T10:00:00`, tz) },
    { key: "3d", label: "In 3 days", at: fromZonedTime(`${ymd(3)}T10:00:00`, tz) },
    { key: "week", label: "Next week", at: fromZonedTime(`${ymd(7)}T10:00:00`, tz) },
  ];
}
