import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/site/prose";
import { BoardMock, TodayMock } from "@/components/site/mocks";
import { formatMoney } from "@/lib/money";

export const metadata: Metadata = { title: "How it works", description: "Import in under an hour, run the daily loop, quote with evidence, and review as an owner.", alternates: { canonical: "/how-it-works" } };
const L = (n: number) => n * 100_000 * 100;

function ImportMock() {
  return (
    <figure className="rounded-[8px] border border-line bg-paper p-5 shadow-[0_30px_60px_-30px_rgba(10,10,10,0.3)]" aria-label="Import wizard summary (sample)">
      <p className="text-[15px] font-semibold">Import leads</p>
      <div className="mt-3 grid grid-cols-4 gap-1.5 text-[11px] font-semibold"><span className="border-t-2 border-ink pt-1">1. Upload</span><span className="border-t-2 border-ink pt-1">2. Map</span><span className="border-t-2 border-red pt-1">3. Check</span><span className="border-t-2 border-line pt-1 text-mute">4. Done</span></div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Rows", "612"], ["Can't import", "9"], ["Already in Connex", "14"], ["Repeated", "6"]].map(([l, v]) => <div key={l} className="rounded bg-ink p-2.5 text-paper"><p className="text-[9.5px] uppercase text-paper/60">{l}</p><p className="tabular text-lg font-semibold">{v}</p></div>)}</div>
      <p className="mt-3 text-[12px]"><strong>583</strong> new leads · <strong>14</strong> merged · <strong>6</strong> skipped · <strong>9</strong> in the error file</p>
      <p className="mt-1 text-[11px] text-mute">Reads “75L”, “1.2 Cr”, Excel dates, +91 / 0 prefixes. Undo for 24 hours.</p>
    </figure>
  );
}
function QuoteMock() {
  return (
    <figure className="rounded-[8px] border border-line bg-paper p-5 shadow-[0_30px_60px_-30px_rgba(10,10,10,0.3)]" aria-label="Quote with evidence (sample)">
      <p className="text-[11px] font-semibold uppercase tracking-wide">Quote with evidence</p>
      <p className="mt-1 text-[15px] font-semibold">2 BHK Apartment · College Road</p>
      <div className="mt-3 grid grid-cols-3 overflow-hidden rounded bg-ink text-paper">{([["Low", 58], ["Median", 62], ["High", 66]] as const).map(([l, v]) => <div key={l} className="p-2.5"><p className="text-[9.5px] uppercase text-paper/60">{l}</p><p className="tabular font-semibold">{formatMoney(L(v))}</p></div>)}</div>
      <div className="mt-3 rounded border-2 border-red p-3"><p className="text-[10px] uppercase text-mute">Our quote</p><p className="tabular text-xl font-semibold">{formatMoney(L(65.1))}</p><p className="text-[11px] text-mute">5% above median · 3 rival asks, seen 20–25 Nov</p></div>
      <p className="mt-2 text-[10.5px] text-mute">Based on market observations entered by the brokerage; not a valuation or guarantee.</p>
    </figure>
  );
}

const STEPS = [
  { n: "1", title: "Import in under an hour", body: "Upload your Excel or CSV, or paste straight from Google Sheets. Connex suggests the column mapping, cleans phones and budgets, shows duplicates before anything is saved, and gives you an error file for the rows it couldn't read. Changed your mind? Undo the whole import for 24 hours.", mock: <ImportMock /> },
  { n: "2", title: "Run the daily loop from Today", body: "Each agent opens Today: leads past the first-contact deadline in red, follow-ups due, site visits, quiet leads to revive, and rival changes in their pockets. Tap Call or WhatsApp, then log what happened in three taps — it works offline and syncs when you're back.", mock: <TodayMock /> },
  { n: "3", title: "Quote with evidence", body: "Before you name a price, check what rival agencies are asking for the same type in the same pocket. Pick the asks you trust, see the low / median / high, set your quote and share a PDF or a view-only link with the buyer.", mock: <QuoteMock /> },
  { n: "4", title: "Owner review", body: "The owner overview shows total, active and hot leads, who hasn't been contacted, the pipeline by stage and the contact gap per agent — every number clicks through to the exact leads behind it. A daily digest is ready at 8 pm.", mock: <BoardMock /> },
];

export default function HowItWorks() {
  return (
    <>
      <PageIntro eyebrow="How it works" title="From your spreadsheet to a disciplined daily loop.">Four steps. Most teams are working from Today the morning after their demo.</PageIntro>
      <div className="mx-auto max-w-[1200px] space-y-20 px-4 py-16 md:px-6">
        {STEPS.map((s, i) => (
          <section key={s.n} className={`grid items-center gap-10 lg:grid-cols-2 [&>*]:min-w-0 ${i % 2 ? "lg:[&>*:first-child]:order-2" : ""}`}>
            <div>
              <p className="tabular text-sm font-semibold text-red">Step {s.n}</p>
              <h2 className="mt-2 text-[30px] font-semibold tracking-[-0.03em]">{s.title}</h2>
              <p className="mt-3 text-[17px] leading-relaxed text-mute">{s.body}</p>
            </div>
            <div>{s.mock}</div>
          </section>
        ))}
        <div className="rounded-[6px] bg-ink p-8 text-paper"><h2 className="text-[26px] font-semibold tracking-[-0.02em]">Want to see it with your own leads?</h2><Link href="/demo" className="mt-5 inline-flex h-12 items-center rounded-[5px] bg-red px-6 font-semibold hover:bg-red-hover">Book a demo</Link></div>
      </div>
    </>
  );
}
