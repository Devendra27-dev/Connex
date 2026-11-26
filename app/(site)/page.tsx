import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BarChart3, Building2, CalendarCheck, FileText, Settings, Users } from "lucide-react";
import { BoardMock, TodayMock } from "@/components/site/mocks";
import { siteConfig, whatsappLink } from "@/site.config";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = {
  title: { absolute: "Connex — Connect your next deal" },
  description: "The follow-up and pricing desk for property brokerages. Never miss a follow-up, never quote blind: a contact ledger, a not-contacted queue and a rival price board on one screen.",
  alternates: { canonical: "/" },
  openGraph: { title: "Connex — Connect your next deal", description: "Your pipeline. Their listings. One screen.", url: "/", type: "website" },
};

const FEATURES = [
  { n: "01", title: "Contact Ledger", body: "Every call, WhatsApp, visit and note, per lead, per agent, with who and when. Permanent — corrections are added, never overwritten. Logging an outcome takes three taps." },
  { n: "02", title: "Not-contacted queue", body: "New leads count down to a first-contact deadline you set (2 hours by default). Miss it and they turn red on Today — for the agent and the owner." },
  { n: "03", title: "Rival price board", body: "What rival agencies are asking, by pocket and property type. Every row is dated and sourced, and goes grey when it's more than 30 days old." },
  { n: "04", title: "Quote with evidence", body: "Show a buyer the rival asks behind your price: lowest, median and highest, with dates and sources. Export a PDF or a view-only link that expires in 7 days." },
];
const FUNNEL = [
  { label: "New", n: 26 }, { label: "Contacted", n: 24 }, { label: "Site Visit", n: 18 }, { label: "Negotiation", n: 12, red: true },
  { label: "Closed — Won", n: 14 }, { label: "Closed — Lost", n: 14 }, { label: "Dormant", n: 12 },
];
const MODULES = [
  { icon: Users, title: "Leads", body: "List, Kanban and lead detail. Quick-add in three fields, duplicate check on phone, import from your sheet in minutes." },
  { icon: Building2, title: "Competitors", body: "Rival listing board, agency watchlist, price bands by pocket and type, bulk import of your own market notes." },
  { icon: BarChart3, title: "Reports", body: "Conversion by stage, visit-to-close, where deals leak, source performance, leaderboard, contact gap and response time." },
  { icon: Settings, title: "Settings", body: "Team and roles, stage names, locations, SLA rules, consent text, message templates, audit log and data export." },
];
const WHO = [
  { title: "Agency owners", body: "See who was called today and who wasn't — without asking. Your owner overview and daily digest show the gaps." },
  { title: "Sales managers", body: "Reassign, review the ledger, and coach from facts: response times, follow-ups due, visits that didn't close." },
  { title: "Growing brokerages", body: "3–15 people running on WhatsApp and Sheets today. Import what you have and start the next morning." },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", name: siteConfig.companyName || "Connex", url: siteConfig.siteUrl, logo: `${siteConfig.siteUrl}/icons/icon-512.png`, ...(siteConfig.supportEmail ? { email: siteConfig.supportEmail } : {}) },
    { "@type": "SoftwareApplication", name: "Connex", applicationCategory: "BusinessApplication", operatingSystem: "Web, Android, iOS (installable web app)", url: siteConfig.siteUrl,
      description: "CRM for property brokerages: contact ledger, follow-up queue, rival price board and quotes with evidence." },
  ],
};

export default function Home() {
  const wa = whatsappLink("Hi, I'd like a Connex demo.");
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {/* Hero */}
      <section className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 pb-16 pt-12 md:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <div>
          <p className="eyebrow">Connex · Connect Your Next.</p>
          <h1 className="mt-5 text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[60px]">Connect your next deal.</h1>
          <p className="mt-5 text-[20px] font-medium tracking-[-0.01em]">Your pipeline. Their listings. One screen.</p>
          <p className="mt-3 max-w-xl text-[17px] leading-relaxed text-mute">The follow-up and pricing desk for property brokerages: who to call today, and what to quote. Never miss a follow-up, never quote blind, and see everything without chasing your team.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/demo" className="inline-flex h-12 items-center gap-2 rounded-[5px] bg-red px-6 text-[15px] font-semibold text-paper hover:bg-red-hover">Book a demo <ArrowRight className="size-4" aria-hidden /></Link>
            <Link href="/how-it-works" className="inline-flex h-12 items-center rounded-[5px] border border-line px-6 text-[15px] font-semibold hover:bg-wash">How it works</Link>
          </div>
          <p className="mt-4 text-sm text-mute">Set up personally with you — import your sheet, invite your team, start the next morning.</p>
        </div>
        <TodayMock />
      </section>

      {/* Stat strip (product facts, not claims) */}
      <section aria-label="Connex at a glance" className="bg-ink text-paper">
        <div className="mx-auto grid max-w-[1200px] grid-cols-2 divide-paper/10 px-4 md:grid-cols-4 md:divide-x md:px-6">
          {[["3 taps", "to log a call outcome"], ["2 h", "default first-contact deadline"], ["7", "pipeline stages, renamable"], ["60 days", "of rival asks behind each quote"]].map(([v, l]) => (
            <div key={l} className="px-2 py-8 md:px-6"><p className="tabular text-[34px] font-semibold tracking-[-0.03em]">{v}</p><p className="mt-1 text-sm text-paper/60">{l}</p></div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="product" className="mx-auto max-w-[1200px] scroll-mt-20 px-4 py-20 md:px-6">
        <p className="eyebrow">Product</p>
        <h2 className="mt-4 max-w-2xl text-[34px] font-semibold leading-tight tracking-[-0.03em]">Built for the daily loop, not for features.</h2>
        <div className="mt-12 grid gap-px overflow-hidden rounded-[6px] border border-line bg-line sm:grid-cols-2">
          {FEATURES.map((f) => (
            <article key={f.n} className="bg-paper p-7">
              <p className="tabular text-sm font-semibold text-red">{f.n}</p>
              <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.02em]">{f.title}</h3>
              <p className="mt-2 leading-relaxed text-mute">{f.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Pipeline */}
      <section id="pipeline" className="scroll-mt-20 border-y border-line bg-wash">
        <div className="mx-auto max-w-[1200px] px-4 py-20 md:px-6">
          <p className="eyebrow">Pipeline</p>
          <h2 className="mt-4 max-w-2xl text-[34px] font-semibold leading-tight tracking-[-0.03em]">Seven stages. Every move recorded.</h2>
          <p className="mt-3 max-w-2xl text-mute">Rename stages to how your team talks. Lost asks for a reason, Won asks for the agreed price, type and pocket — so “where deals leak” and closing prices are real numbers, not guesses.</p>
          <ol className="mt-10 grid gap-2 sm:grid-cols-7" aria-label="Sample pipeline">
            {FUNNEL.map((s) => (
              <li key={s.label} className="rounded-[6px] border border-line bg-paper p-4">
                <p className={`text-[13px] font-semibold ${s.red ? "text-red" : ""}`}>{s.label}</p>
                <p className="tabular mt-2 text-[28px] font-semibold">{s.n}</p>
                <div className="mt-2 h-1.5 rounded bg-wash"><div className={`h-full rounded ${s.red ? "bg-red" : "bg-ink"}`} style={{ width: `${(s.n / 26) * 100}%` }} /></div>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-mute">Sample workspace.</p>
        </div>
      </section>

      {/* Competitor intel */}
      <section id="intel" className="mx-auto grid max-w-[1200px] scroll-mt-20 items-center gap-12 px-4 py-20 md:px-6 lg:grid-cols-2">
        <div>
          <p className="eyebrow">Competitor intelligence</p>
          <h2 className="mt-4 text-[34px] font-semibold leading-tight tracking-[-0.03em]">Know what CityScape is asking on Gangapur Road before your buyer does.</h2>
          <p className="mt-4 leading-relaxed text-mute">Your agents already hear rival prices — on site visits, from buyers, in brokers&apos; WhatsApp circulars. Connex turns those notes into a board: agency, type, pocket, price and the date it was seen. Every row says where it came from. Nothing is scraped.</p>
          <div className="mt-6 rounded-[6px] border border-line p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-mute">Sample entry</p>
            <p className="mt-2 text-[15px]"><strong>Nashik Homes Realty</strong> · 3 BHK Apartment · College Road · <strong className="tabular">{formatMoney(98 * 100_000 * 100)}</strong></p>
            <p className="mt-1 text-sm text-mute">Updated 2 days ago · source: client provided</p>
          </div>
          <Link href="/data-policy" className="mt-5 inline-flex items-center gap-1 text-sm font-semibold underline underline-offset-4">How rival data is collected <ArrowRight className="size-4" aria-hidden /></Link>
        </div>
        <BoardMock />
      </section>

      {/* Modules */}
      <section className="border-t border-line">
        <div className="mx-auto max-w-[1200px] px-4 py-20 md:px-6">
          <p className="eyebrow">Four modules</p>
          <h2 className="mt-4 text-[34px] font-semibold tracking-[-0.03em]">Everything a brokerage needs. Nothing it doesn&apos;t.</h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {MODULES.map((m) => (
              <article key={m.title} className="rounded-[6px] border border-line p-6">
                <m.icon className="size-6" aria-hidden />
                <h3 className="mt-4 text-[18px] font-semibold">{m.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-mute">{m.body}</p>
              </article>
            ))}
          </div>
          <p className="mt-6 flex flex-wrap items-center gap-2 text-sm text-mute"><CalendarCheck className="size-4" aria-hidden />Plus <strong className="text-ink">Today</strong> — the home screen every agent opens first. <FileText className="ml-2 size-4" aria-hidden />Works on any phone; installable, and logs calls even offline.</p>
        </div>
      </section>

      {/* Who */}
      <section id="who" className="scroll-mt-20 border-t border-line bg-wash">
        <div className="mx-auto max-w-[1200px] px-4 py-20 md:px-6">
          <p className="eyebrow">Who it&apos;s for</p>
          <h2 className="mt-4 text-[34px] font-semibold tracking-[-0.03em]">Made for 3–15 person brokerages.</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {WHO.map((w) => (
              <article key={w.title} className="rounded-[6px] border border-line bg-paper p-6"><h3 className="text-[18px] font-semibold">{w.title}</h3><p className="mt-2 leading-relaxed text-mute">{w.body}</p></article>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="bg-ink text-paper">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start gap-6 px-4 py-20 md:flex-row md:items-end md:justify-between md:px-6">
          <div>
            <p className="eyebrow !text-paper">Book a demo</p>
            <h2 className="mt-4 max-w-xl text-[36px] font-semibold leading-tight tracking-[-0.03em]">See your own leads in Connex, on a 30-minute call.</h2>
            <p className="mt-3 max-w-xl text-paper/60">We&apos;ll import a sample of your sheet and walk your team through Today, the ledger and the rival board.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/demo" className="inline-flex h-12 items-center rounded-[5px] bg-red px-6 text-[15px] font-semibold text-paper hover:bg-red-hover">Book a demo</Link>
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center rounded-[5px] border border-paper/30 px-6 text-[15px] font-semibold hover:bg-paper/10">WhatsApp us</a>}
          </div>
        </div>
      </section>
    </>
  );
}
