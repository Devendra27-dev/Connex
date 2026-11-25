import { describe, expect, it } from "vitest";
import {
  formatDuration, formatRelative, freshness, ageInDays, isNotContacted, isAwaitingFirstContact, isDormantCandidate,
  slaChip, startOfDayInTz, followupPresets, formatDateTime, todayYmd, zonedLocalToUtc,
} from "@/lib/time";

const now = new Date("2026-11-25T12:00:00Z"); // 17:30 IST

describe("durations", () => {
  it("formats", () => {
    expect(formatDuration(3 * 3600e3 + 20 * 60e3)).toBe("3 h 20 m");
    expect(formatDuration(45 * 60e3)).toBe("45 m");
    expect(formatDuration(2 * 86400e3 + 4 * 3600e3)).toBe("2 d 4 h");
  });
  it("relative", () => {
    expect(formatRelative(new Date(now.getTime() - 3 * 86400e3), now)).toBe("3 d ago");
    expect(formatRelative(new Date(now.getTime() - 30e3), now)).toBe("just now");
    expect(formatRelative(null, now)).toBe("never");
  });
});

describe("timezone boundaries (Asia/Kolkata vs UTC)", () => {
  it("IST day starts at 18:30Z previous day", () => {
    expect(startOfDayInTz(now, "Asia/Kolkata").toISOString()).toBe("2026-11-24T18:30:00.000Z");
    expect(startOfDayInTz(now, "UTC").toISOString()).toBe("2026-11-25T00:00:00.000Z");
  });
  it("23:59 IST is still the same IST date while UTC date differs", () => {
    const late = new Date("2026-11-25T18:29:00Z"); // 23:59 IST
    expect(todayYmd("Asia/Kolkata", late)).toBe("2026-11-25");
    const after = new Date("2026-11-25T18:31:00Z"); // 00:01 IST next day
    expect(todayYmd("Asia/Kolkata", after)).toBe("2026-11-26");
    expect(todayYmd("UTC", after)).toBe("2026-11-25");
  });
  it("local input round-trips", () => {
    expect(zonedLocalToUtc("2026-11-26T10:00", "Asia/Kolkata").toISOString()).toBe("2026-11-26T04:30:00.000Z");
    expect(formatDateTime("2026-11-26T04:30:00Z", "Asia/Kolkata")).toBe("26 Nov 2026, 10:00 AM");
  });
  it("DST zones are handled by tz database", () => {
    // London switches to BST on 29 Mar 2026; 10:00 local is 09:00Z after the switch
    expect(zonedLocalToUtc("2026-03-30T10:00", "Europe/London").toISOString()).toBe("2026-03-30T09:00:00.000Z");
    expect(zonedLocalToUtc("2026-03-27T10:00", "Europe/London").toISOString()).toBe("2026-03-27T10:00:00.000Z");
  });
  it("follow-up presets land at 10:00 local", () => {
    const [, tomorrow] = followupPresets(now, "Asia/Kolkata");
    expect(tomorrow.at.toISOString()).toBe("2026-11-26T04:30:00.000Z");
  });
});

describe("freshness", () => {
  it("buckets by calendar age in tz", () => {
    expect(ageInDays("2026-11-25", now)).toBe(0);
    expect(freshness("2026-11-18", now)).toBe("fresh");   // 7 d
    expect(freshness("2026-11-17", now)).toBe("aging");   // 8 d
    expect(freshness("2026-10-26", now)).toBe("aging");   // 30 d
    expect(freshness("2026-10-25", now)).toBe("stale");   // 31 d
  });
});

describe("SLA & dormant calculators", () => {
  const s = { sla_hours: 2, no_contact_days: 7, dormant_days: 30 };
  const lead = (createdHoursAgo: number, lastContactDaysAgo: number | null, kind = "open") => ({
    created_at: new Date(now.getTime() - createdHoursAgo * 3600e3).toISOString(),
    last_contacted_at: lastContactDaysAgo === null ? null : new Date(now.getTime() - lastContactDaysAgo * 86400e3).toISOString(),
    stage_kind: kind,
  });
  it("not contacted after SLA", () => {
    expect(isNotContacted(lead(1, null), s, now)).toBe(false);
    expect(isAwaitingFirstContact(lead(1, null), s, now)).toBe(true);
    expect(isNotContacted(lead(3, null), s, now)).toBe(true);
    expect(isNotContacted(lead(500, 8), s, now)).toBe(true);
    expect(isNotContacted(lead(500, 2), s, now)).toBe(false);
    expect(isNotContacted(lead(3, null, "won"), s, now)).toBe(false);
    expect(isNotContacted({ ...lead(3, null), is_invalid: true }, s, now)).toBe(false);
  });
  it("dormant", () => {
    expect(isDormantCandidate(lead(24 * 40, 31), s, now)).toBe(true);
    expect(isDormantCandidate(lead(24 * 40, 5), s, now)).toBe(false);
    expect(isDormantCandidate(lead(1, null, "dormant"), s, now)).toBe(true);
    expect(isDormantCandidate(lead(24 * 40, null, "lost"), s, now)).toBe(false);
  });
  it("chips", () => {
    expect(slaChip(lead(3 + 20 / 60 + 2, null), s, now)).toEqual({ text: "Overdue 3 h 20 m", tone: "red" });
    expect(slaChip(lead(1.25, null), s, now)).toEqual({ text: "Due in 45 m", tone: "neutral" });
  });
});
