import type { Metadata } from "next";
import { PageIntro } from "@/components/site/prose";
import { whatsappLink } from "@/site.config";
import { DemoForm } from "./demo-form";

export const metadata: Metadata = { title: "Book a demo", description: "See Connex with your own leads on a 30-minute call. Tell us about your brokerage and we'll set it up.", alternates: { canonical: "/demo" } };

export default function DemoPage() {
  const wa = whatsappLink("Hi, I'd like a Connex demo.");
  return (
    <>
      <PageIntro eyebrow="Book a demo" title="See Connex with your own leads.">A 30-minute call. We&apos;ll look at how your team works today, import a sample of your sheet, and walk through Today, the ledger and the rival board.</PageIntro>
      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 md:px-6 lg:grid-cols-[1.4fr_1fr]">
        <DemoForm whatsapp={wa} />
        <aside className="space-y-4">
          {wa && (
            <div className="rounded-[6px] border border-line p-5">
              <p className="font-semibold">Prefer WhatsApp?</p>
              <p className="mt-1 text-sm text-mute">Message us directly and we&apos;ll find a time.</p>
              <a href={wa} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex h-11 items-center rounded-[5px] bg-ink px-4 text-sm font-semibold text-paper" data-testid="demo-whatsapp">WhatsApp us</a>
            </div>
          )}
          <div className="rounded-[6px] bg-wash p-5 text-sm">
            <p className="font-semibold">What happens next</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-mute"><li>We call or WhatsApp you at your preferred time.</li><li>30-minute demo with a sample of your data.</li><li>If it fits, we set up your workspace and team logins personally.</li></ol>
          </div>
        </aside>
      </div>
    </>
  );
}
