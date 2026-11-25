import { describe, expect, it } from "vitest";
import { normalisePhone, formatPhone, whatsAppLink, fillTemplate } from "@/lib/phone";

describe("normalisePhone (IN default)", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["98765 43210", "+919876543210"],
    ["98765-43210", "+919876543210"],
    ["098765 43210", "+919876543210"],
    ["+91 98765 43210", "+919876543210"],
    ["+91-98765-43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["0091 98765 43210", "+919876543210"],
    ["(+91) 90000 12345", "+919000012345"],
  ])("%s -> %s", (input, e164) => expect(normalisePhone(input)).toEqual({ ok: true, e164 }));
  it.each(["", "12345", "5876543210", "98765432101", "abcdefghij", "+91 12345 67890"])("rejects %j", (s) => {
    expect(normalisePhone(s).ok).toBe(false);
  });
  it("other countries", () => {
    expect(normalisePhone("+44 7911 123456")).toEqual({ ok: true, e164: "+447911123456" });
    expect(normalisePhone("07911 123456", "GB")).toEqual({ ok: true, e164: "+447911123456" });
    expect(normalisePhone("(415) 555-2671", "US")).toEqual({ ok: true, e164: "+14155552671" });
  });
});

describe("display & links", () => {
  it("formats Indian mobiles", () => expect(formatPhone("+919876543210")).toBe("+91 98765 43210"));
  it("wa.me link", () => expect(whatsAppLink("+919876543210", "Hi Ravi")).toBe("https://wa.me/919876543210?text=Hi%20Ravi"));
  it("templates", () => expect(fillTemplate("Hi {name}, {agent} here", { name: "Asha", agent: "Ravi" })).toBe("Hi Asha, Ravi here"));
});
