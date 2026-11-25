import { getRequestConfig } from "next-intl/server";

// V1 ships English only. Marathi/Hindi message files exist as scaffolding; switching locales later
// means reading a cookie here (kept static now so marketing pages stay statically generated).
export const LOCALES = ["en", "mr", "hi"] as const;
export const DEFAULT_LOCALE = "en";

export default getRequestConfig(async () => {
  const locale = DEFAULT_LOCALE;
  return { locale, messages: (await import(`../messages/${locale}.json`)).default, timeZone: "Asia/Kolkata" };
});
