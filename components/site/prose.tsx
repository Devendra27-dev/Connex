import { siteConfig } from "@/site.config";

export function PageIntro({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="border-b border-line">
      <div className="mx-auto max-w-[1200px] px-4 py-14 md:px-6">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-4 max-w-3xl text-[38px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[46px]">{title}</h1>
        {children && <div className="mt-4 max-w-2xl text-[17px] leading-relaxed text-mute">{children}</div>}
      </div>
    </div>
  );
}

export function Prose({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[760px] px-4 py-12 md:px-6 [&_a]:font-semibold [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-10 [&_h2]:text-[22px] [&_h2]:font-semibold [&_h2]:tracking-[-0.02em] [&_h3]:mt-6 [&_h3]:font-semibold [&_li]:mt-1.5 [&_ol]:mt-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mt-3 [&_p]:leading-relaxed [&_table]:mt-4 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
      {children}
    </div>
  );
}

export function DraftBanner() {
  return (
    <div role="note" className="border-b border-amber/40 bg-[#fbf1dc] px-4 py-2.5 text-center text-sm text-ink">
      <strong>v0 pilot terms — under review.</strong> Plain-language draft dated {siteConfig.legalVersionDate}; it will be reviewed by a practising advocate before general availability.
    </div>
  );
}

export const placeholder = (v: string, label: string) => v || `[${label} — to be confirmed]`;
