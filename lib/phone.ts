import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

export type PhoneResult = { ok: true; e164: string } | { ok: false; error: string };

/**
 * Normalise to E.164. Default India: accepts "98765 43210", "098765-43210", "+91 98765 43210",
 * "919876543210". Indian mobiles must be 10 digits starting 6–9.
 */
export function normalisePhone(input: string | null | undefined, country: CountryCode = "IN"): PhoneResult {
  const raw = (input ?? "").trim();
  if (!raw) return { ok: false, error: "Enter a phone number" };
  if (/[a-z]/i.test(raw.replace(/ext\.?|x/gi, ""))) return { ok: false, error: "Phone number can only contain digits" };
  const hasPlus = raw.startsWith("+") || raw.startsWith("00");
  let digits = raw.replace(/[^0-9]/g, "");
  if (raw.startsWith("00")) digits = digits.slice(2);

  if (country === "IN" && (!hasPlus || digits.startsWith("91"))) {
    let d = digits;
    if (hasPlus && d.startsWith("91")) d = d.slice(2);
    else if (!hasPlus && d.length === 12 && d.startsWith("91")) d = d.slice(2);
    else if (!hasPlus && d.length === 11 && d.startsWith("0")) d = d.slice(1);
    if (d.length !== 10) return { ok: false, error: "Indian mobile numbers have 10 digits" };
    if (!/^[6-9]/.test(d)) return { ok: false, error: "Indian mobile numbers start with 6, 7, 8 or 9" };
    return { ok: true, e164: `+91${d}` };
  }

  const parsed = parsePhoneNumberFromString(hasPlus ? `+${digits}` : digits, country);
  if (!parsed || !parsed.isValid()) return { ok: false, error: "Enter a valid phone number" };
  return { ok: true, e164: parsed.number };
}

/** Display: +91 98765 43210 for India, international format otherwise. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "—";
  if (/^\+91[6-9]\d{9}$/.test(e164)) return `+91 ${e164.slice(3, 8)} ${e164.slice(8)}`;
  const p = parsePhoneNumberFromString(e164);
  return p ? p.formatInternational() : e164;
}

export function telLink(e164: string) {
  return `tel:${e164}`;
}

/** wa.me wants digits only, no plus. Optional prefilled text. */
export function whatsAppLink(e164: string, text?: string) {
  const digits = e164.replace(/[^0-9]/g, "");
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function fillTemplate(body: string, vars: Record<string, string | undefined>) {
  return body.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}
