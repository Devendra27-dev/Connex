import type { MetadataRoute } from "next";
import { siteConfig } from "@/site.config";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/how-it-works", "/compare", "/security", "/data-policy", "/demo", "/contact", "/privacy", "/terms", "/dpa"];
  return pages.map((p) => ({ url: `${siteConfig.siteUrl}${p}`, lastModified: new Date(siteConfig.legalVersionDate), changeFrequency: "monthly", priority: p === "" ? 1 : 0.6 }));
}
