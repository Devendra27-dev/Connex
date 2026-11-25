import { describe, expect, it } from "vitest";
import { formatMoney, formatMoneyExact, parseMoneyInput, groupIndian, pctDelta, pricePerSqft } from "@/lib/money";

const rupees = (r: number) => r * 100;

describe("formatMoney INR", () => {
  it.each([
    [rupees(4_800_000), "₹48 L"],
    [rupees(8_250_000), "₹82.5 L"],
    [rupees(13_500_000), "₹1.35 Cr"],
    [rupees(7_500_000), "₹75 L"],
    [rupees(12_000_000), "₹1.2 Cr"],
    [rupees(10_000_000), "₹1 Cr"],
    [rupees(100_000), "₹1 L"],
    [rupees(95_000), "₹95,000"],
    [rupees(950), "₹950"],
    [rupees(1_234_567_890), "₹123.46 Cr"],
  ])("%s -> %s", (minor, out) => expect(formatMoney(minor, "INR")).toBe(out));
  it("handles null", () => expect(formatMoney(null)).toBe("—"));
});

describe("formatMoney USD/GBP", () => {
  it("USD", () => {
    expect(formatMoney(rupees(1_200_000), "USD")).toBe("$1.2M");
    expect(formatMoney(rupees(850_000), "USD")).toBe("$850K");
    expect(formatMoney(rupees(950), "USD")).toBe("$950");
  });
  it("GBP", () => expect(formatMoney(rupees(425_000), "GBP")).toBe("£425K"));
});

describe("formatMoneyExact", () => {
  it("Indian grouping", () => {
    expect(formatMoneyExact(rupees(950_000), "INR")).toBe("₹9,50,000");
    expect(formatMoneyExact(rupees(13_500_000), "INR")).toBe("₹1,35,00,000");
    expect(groupIndian("1234")).toBe("1,234");
  });
  it("US grouping", () => expect(formatMoneyExact(rupees(7_500_000), "USD")).toBe("$7,500,000"));
});

describe("parseMoneyInput", () => {
  it.each([
    ["75L", 7_500_000],
    ["75 lakh", 7_500_000],
    ["75 lakhs", 7_500_000],
    ["75 lac", 7_500_000],
    ["1.2cr", 12_000_000],
    ["1.2 Cr", 12_000_000],
    ["1.35 crore", 13_500_000],
    ["7500000", 7_500_000],
    ["7,500,000", 7_500_000],
    ["75,00,000", 7_500_000],
    ["₹ 48 L", 4_800_000],
    ["Rs. 82.5L", 8_250_000],
    ["250k", 250_000],
    ["$1.2m", 1_200_000],
  ])("%s -> %s", (s, major) => expect(parseMoneyInput(s)).toEqual({ ok: true, minor: major * 100 }));
  it.each(["", "-5L", "abc", "12xyz", "0", "1.2.3", "NaN", "(500)"])("rejects %j", (s) => {
    const r = parseMoneyInput(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(3);
  });
});

describe("helpers", () => {
  it("pctDelta", () => {
    expect(pctDelta(110, 100)).toBeCloseTo(10);
    expect(pctDelta(1, 0)).toBeNull();
  });
  it("pricePerSqft", () => {
    expect(pricePerSqft(rupees(5_000_000), 1000)).toBe(rupees(5000));
    expect(pricePerSqft(100, null)).toBeNull();
  });
});
