// Owner-supplied business details. Everything comes from env so nothing fake is hardcoded.
// Any value left empty is hidden on the site and listed in TODO-BEFORE-LAUNCH.md.
const env = (k: string) => (process.env[k] ?? "").trim();

export const siteConfig = {
  name: "Connex",
  tagline: "Connect Your Next.",
  promise: "Your pipeline. Their listings. One screen.",
  companyName: env("NEXT_PUBLIC_COMPANY_NAME"),
  supportEmail: env("NEXT_PUBLIC_SUPPORT_EMAIL"),
  whatsappNumber: env("NEXT_PUBLIC_WHATSAPP_NUMBER"), // E.164, e.g. +9198XXXXXXXX
  phone: env("NEXT_PUBLIC_PHONE"),
  city: env("NEXT_PUBLIC_CITY") || "Nashik",
  governingLawCity: env("NEXT_PUBLIC_GOVERNING_LAW_CITY"),
  grievanceContact: env("NEXT_PUBLIC_GRIEVANCE_CONTACT"),
  siteUrl: (env("NEXT_PUBLIC_SITE_URL") || env("SITE_URL") || "http://localhost:3000").replace(/\/$/, ""),
  compareLastReviewed: env("NEXT_PUBLIC_COMPARE_LAST_REVIEWED") || "2026-11-25",
  legalVersionDate: "2026-11-25",
};

export function whatsappLink(text?: string) {
  if (!siteConfig.whatsappNumber) return null;
  const digits = siteConfig.whatsappNumber.replace(/[^0-9]/g, "");
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export const REQUIRED_CONFIG = [
  "NEXT_PUBLIC_COMPANY_NAME",
  "NEXT_PUBLIC_SUPPORT_EMAIL",
  "NEXT_PUBLIC_WHATSAPP_NUMBER",
  "NEXT_PUBLIC_PHONE",
  "NEXT_PUBLIC_GOVERNING_LAW_CITY",
  "NEXT_PUBLIC_GRIEVANCE_CONTACT",
  "NEXT_PUBLIC_SITE_URL",
] as const;
