// Static, accurate mocks of real Connex screens (same tokens, formatters and layout as the app).
import { Flame, MessageCircle, PenLine, Phone } from "lucide-react";
import { formatMoney } from "@/lib/money";

const L = (lakh: number) => lakh * 100_000 * 100;

function Chip({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "red" | "outline" | "ink" | "muted" }) {
  const cls = { neutral: "bg-wash text-ink", red: "bg-red text-paper", outline: "border border-line text-ink", ink: "bg-ink text-paper", muted: "bg-wash text-mute" }[tone];
  return <span className={`inline-flex h-5 items-center whitespace-nowrap rounded-[4px] px-1.5 text-[10.5px] font-semibold ${cls}`}>{children}</span>;
}

function Row({ name, stage, stageTone, chip, chipTone, meta, hot }: { name: string; stage: string; stageTone?: "red" | "neutral"; chip: string; chipTone: "red" | "outline"; meta: string; hot?: boolean }) {
  return (
    <div className="flex items-center gap-2 border-t border-line-soft px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12.5px] font-semibold">{name}</span>
          {hot && <Flame className="size-3 text-red" aria-hidden />}
          <Chip tone={stageTone ?? "neutral"}>{stage}</Chip>
          <Chip tone={chipTone}>{chip}</Chip>
        </div>
        <p className="mt-0.5 truncate text-[11px] text-mute">{meta}</p>
      </div>
      <div className="hidden shrink-0 items-center gap-1 sm:flex" aria-hidden>
        <span className="flex size-7 items-center justify-center rounded-[4px] border border-line"><Phone className="size-3" /></span>
        <span className="flex size-7 items-center justify-center rounded-[4px] border border-line"><MessageCircle className="size-3" /></span>
        <span className="flex h-7 items-center gap-1 rounded-[4px] bg-ink px-2 text-[10.5px] font-semibold text-paper"><PenLine className="size-3" />Log</span>
      </div>
    </div>
  );
}

function SectionHead({ n, title, hint, red }: { n: number; title: string; hint: string; red?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-3 py-2.5">
      <span className={`flex h-6 min-w-6 items-center justify-center rounded-[4px] px-1 text-[11px] font-bold text-paper ${red ? "bg-red" : "bg-ink"}`}>{n}</span>
      <div><p className="text-[12.5px] font-semibold">{title}</p><p className="text-[10.5px] text-mute">{hint}</p></div>
    </div>
  );
}

/** Mock of the Today screen. */
export function TodayMock() {
  return (
    <figure className="overflow-hidden rounded-[8px] border border-line bg-paper shadow-[0_30px_60px_-30px_rgba(10,10,10,0.35)]" aria-label="Connex Today screen (sample data)">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <span className="size-2.5 rounded-full bg-[#ddd]" /><span className="size-2.5 rounded-full bg-[#ddd]" /><span className="size-2.5 rounded-full bg-[#ddd]" />
        <span className="ml-2 h-5 flex-1 rounded bg-wash" />
      </div>
      <div className="space-y-3 p-3 sm:p-4">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em]"><span className="h-0.5 w-4 bg-red" />Thursday, 26 November</p>
          <p className="mt-1 text-[17px] font-semibold tracking-[-0.02em]">Good morning, Priya</p>
        </div>
        <div className="overflow-hidden rounded-[6px] border border-line">
          <SectionHead n={3} title="Not contacted" hint="No contact within 2 h of arriving" red />
          <Row name="Aarav Gaikwad" stage="New" chip="Overdue 3 h 20 m" chipTone="red" meta="+91 90000 10002 · never contacted · 99acres" />
          <Row name="Ketan Kadam" stage="Negotiation" stageTone="red" chip="Quiet 8 d" chipTone="red" meta="+91 90000 10544 · last contact: 8 d ago by Ravi" hot />
          <Row name="Ananya Shinde" stage="New" chip="Due in 45 m" chipTone="outline" meta="+91 90000 10021 · never contacted · Website form" />
        </div>
        <div className="overflow-hidden rounded-[6px] border border-line">
          <SectionHead n={2} title="Follow-ups due" hint="Overdue and due today" red />
          <Row name="Meera More" stage="Site Visit" chip="Due 11:00 am" chipTone="outline" meta="Follow up · last contact: 2 d ago by Sneha" />
        </div>
        <div className="overflow-hidden rounded-[6px] border border-line">
          <SectionHead n={2} title="Rival changes in my pockets" hint="Added in the last 7 days where your leads want to buy" />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-line-soft px-3 py-2 text-[11.5px]">
            <span className="font-semibold">CityScape Properties</span><span>2 BHK Apartment · Gangapur Road</span><span className="font-semibold">{formatMoney(L(62))}</span><span className="text-mute">seen 24 Nov (2 d) · Own observation</span>
          </div>
        </div>
      </div>
      <figcaption className="sr-only">Sample data. Names and numbers are fictional.</figcaption>
    </figure>
  );
}

export const SAMPLE_RIVALS = [
  { agency: "CityScape Properties", what: "2 BHK Apartment", pocket: "Gangapur Road", price: L(62), seen: "24 Nov 2026", age: 2, source: "Own observation", verified: true },
  { agency: "Nashik Homes Realty", what: "3 BHK Apartment", pocket: "College Road", price: L(98), seen: "22 Nov 2026", age: 4, source: "Client provided", verified: false },
  { agency: "CityScape Properties", what: "Commercial shop", pocket: "Mumbai Naka", price: L(69.5), seen: "15 Nov 2026", age: 11, source: "Public register", verified: true },
  { agency: "Nashik Homes Realty", what: "3 BHK Independent house", pocket: "Indira Nagar", price: L(135), seen: "18 Oct 2026", age: 39, source: "Partner", verified: false },
];

/** Mock of the Competitors board, including amber (8–30 d) and grey (>30 d) freshness. */
export function BoardMock() {
  return (
    <figure className="overflow-hidden rounded-[8px] border border-line bg-paper shadow-[0_30px_60px_-30px_rgba(10,10,10,0.35)]" aria-label="Connex Competitors board (sample data)">
      <div className="border-b border-line px-4 py-3">
        <p className="text-[15px] font-semibold">Competitors</p>
        <p className="text-[11px] text-mute">Last updated 26 Nov 2026 · 40 entries · 10 verified</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-[11.5px]">
          <thead className="bg-wash text-[10px] uppercase tracking-wide text-mute"><tr>{["Agency", "Type", "Pocket", "Asking", "Date seen", "Source"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {SAMPLE_RIVALS.map((r) => (
              <tr key={r.agency + r.pocket} className={`border-t border-line-soft ${r.age > 30 ? "text-mute-2" : ""}`}>
                <td className="px-3 py-2 font-semibold">{r.agency}{r.verified && <span className="ml-1 text-green" aria-label="verified">✓</span>}</td>
                <td className="px-3 py-2">{r.what}</td>
                <td className="px-3 py-2">{r.pocket}</td>
                <td className="tabular px-3 py-2 font-semibold">{formatMoney(r.price)}</td>
                <td className={`whitespace-nowrap px-3 py-2 ${r.age > 7 && r.age <= 30 ? "font-semibold text-amber" : ""}`}>{r.seen} <span className="font-normal">({r.age} d)</span></td>
                <td className="px-3 py-2">{r.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className="border-t border-line-soft px-4 py-2 text-[10.5px] text-mute">Amber = 8–30 days old. Grey = older than 30 days and left out of price bands. Sample data.</figcaption>
    </figure>
  );
}
