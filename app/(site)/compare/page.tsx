import type { Metadata } from "next";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { PageIntro } from "@/components/site/prose";
import { siteConfig } from "@/site.config";
import { formatCalendarDate } from "@/lib/time";

export const metadata: Metadata = { title: "Connex vs Sheets + WhatsApp", description: "A factual comparison of running a brokerage on Google Sheets and WhatsApp versus Connex.", alternates: { canonical: "/compare" } };

type Cell = { v: "yes" | "partial" | "no"; note: string };
const yes = (note = ""): Cell => ({ v: "yes", note });
const part = (note: string): Cell => ({ v: "partial", note });
const no = (note = ""): Cell => ({ v: "no", note });
const ROWS: Array<[string, Cell, Cell]> = [
  ["One list of every lead, per agent", part("Possible, but copies drift between sheets"), yes()],
  ["Who contacted whom, and when", part("Scattered across personal WhatsApp chats and call logs"), yes("Contact Ledger per lead; entries can't be edited or deleted")],
  ["Leads not contacted within a deadline, flagged", no("Needs someone to check manually"), yes("Red queue on Today, default 2 h")],
  ["Follow-up reminders", part("Phone reminders, per person"), yes("Tasks with due times, snooze, overdue in red")],
  ["Duplicate phone numbers caught on entry", part("Only with formulas you maintain"), yes("On every add and import")],
  ["Rival asking prices, dated and sourced", no("Usually lives in someone's head or chat"), yes("Board, price bands by pocket, freshness")],
  ["Quote backed by rival evidence (PDF / link)", no(), yes()],
  ["Conversion, leak and response-time reports", part("Manual pivot tables"), yes("Built in; every number links to its leads")],
  ["Roles: agents see only their own leads", part("Sheet sharing is all-or-nothing per file"), yes("Owner / manager / agent, enforced in the database")],
  ["Audit log of exports, deletions, role changes", no(), yes()],
  ["Consent record per lead", no(), yes("With notice version and withdrawal")],
  ["Works on a phone, logs offline", part("Sheets app works; WhatsApp is separate"), yes("Installable web app with offline logging")],
  ["Cost of the tools themselves", yes("Free"), part("Quoted for your team — book a demo")],
  ["Learning curve", yes("Everyone already knows them"), part("About an hour to import and learn Today")],
];

function Mark({ c }: { c: Cell }) {
  return (
    <span className="flex items-start gap-2">
      {c.v === "yes" ? <Check className="mt-0.5 size-4 shrink-0 text-green" aria-label="Yes" /> : <Minus className={`mt-0.5 size-4 shrink-0 ${c.v === "partial" ? "text-amber" : "text-mute-2"}`} aria-label={c.v === "partial" ? "Partly" : "No"} />}
      <span className="text-sm">{c.v === "no" && !c.note ? "No" : c.note || (c.v === "yes" ? "Yes" : "")}</span>
    </span>
  );
}

export default function Compare() {
  return (
    <>
      <PageIntro eyebrow="Compare" title="Connex vs Google Sheets + WhatsApp.">An honest look at what you have today and what changes. Sheets and WhatsApp are good tools — this is about running a sales team on them.</PageIntro>
      <div className="mx-auto max-w-[1000px] px-4 py-12 md:px-6">
        <div className="overflow-x-auto rounded-[6px] border border-line">
          <table className="w-full min-w-[640px] text-left">
            <caption className="sr-only">Feature comparison</caption>
            <thead className="bg-wash text-[12px] uppercase tracking-wide text-mute"><tr><th scope="col" className="px-4 py-3">Need</th><th scope="col" className="px-4 py-3">Sheets + WhatsApp</th><th scope="col" className="px-4 py-3 text-ink">Connex</th></tr></thead>
            <tbody>{ROWS.map(([need, a, b]) => <tr key={need} className="border-t border-line-soft align-top"><th scope="row" className="px-4 py-3 text-sm font-semibold">{need}</th><td className="px-4 py-3"><Mark c={a} /></td><td className="px-4 py-3"><Mark c={b} /></td></tr>)}</tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-mute">Last reviewed {formatCalendarDate(siteConfig.compareLastReviewed)}. Based on the standard features of Google Sheets and WhatsApp as typically used by brokerages; no third-party add-ons assumed.</p>
        <Link href="/demo" className="mt-8 inline-flex h-12 items-center rounded-[5px] bg-red px-6 font-semibold text-paper hover:bg-red-hover">Book a demo</Link>
      </div>
    </>
  );
}
