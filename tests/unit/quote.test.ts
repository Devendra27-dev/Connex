import { describe, expect, it } from "vitest";
import { quoteStats, deltaLabel } from "@/lib/quote";

const row = (id: string, lakh: number) => ({ id, agency: "A", location: "P", property_type: "apartment", bhk: "2", area_sqft: null, price: lakh * 100_000_00, currency: "INR", observed_at: "2026-11-20", source_type: "own_observation", source_note: null });
const rows = [row("a", 50), row("b", 60), row("c", 70), row("d", 200)];

describe("quote evidence stats (AC19)", () => {
  it("uses only included rows", () => {
    const s = quoteStats(rows, new Set(["a", "b", "c"]), 66 * 100_000_00);
    expect(s).toEqual({ n: 3, low: 50 * 100_000_00, high: 70 * 100_000_00, median: 60 * 100_000_00, deltaPct: 10 });
  });
  it("even count median interpolates; excluding an outlier changes it", () => {
    expect(quoteStats(rows, new Set(["a", "b", "c", "d"]), null).median).toBe(65 * 100_000_00);
    expect(quoteStats(rows, new Set([]), 1).median).toBeNull();
  });
  it("labels", () => {
    expect(deltaLabel(10)).toBe("10% above median");
    expect(deltaLabel(-4.44)).toBe("4.4% below median");
    expect(deltaLabel(0)).toBe("at the median");
    expect(deltaLabel(null)).toBe("—");
  });
});
