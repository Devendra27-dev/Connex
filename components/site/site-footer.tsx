import Link from "next/link";
import { Logo } from "@/components/logo";
import { siteConfig, whatsappLink } from "@/site.config";

export function SiteFooter() {
  const wa = whatsappLink("Hi, I'd like to know more about Connex.");
  const year = 2026;
  return (
    <footer className="border-t border-line bg-paper">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 md:grid-cols-4 md:px-6">
        <div className="md:col-span-2">
          <Logo />
          <p className="mt-3 max-w-sm text-sm text-mute">The follow-up and pricing desk for property brokerages. Who to call today, and what to quote.</p>
          <div className="mt-4 space-y-1 text-sm">
            {siteConfig.companyName && <p className="font-semibold">{siteConfig.companyName}</p>}
            {siteConfig.supportEmail && <p>Support: <a className="underline underline-offset-4" href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a></p>}
            {siteConfig.phone && <p>Phone: <a className="underline underline-offset-4" href={`tel:${siteConfig.phone.replace(/\s/g, "")}`}>{siteConfig.phone}</a></p>}
            {wa && <p><a className="underline underline-offset-4" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp us</a></p>}
            <p>Grievance officer (DPDP): {siteConfig.grievanceContact || <Link className="underline underline-offset-4" href="/contact">see Contact</Link>}</p>
          </div>
        </div>
        <nav aria-label="Product" className="text-sm">
          <p className="mb-3 font-semibold">Product</p>
          <ul className="space-y-2 text-mute">
            <li><Link className="hover:text-ink" href="/how-it-works">How it works</Link></li>
            <li><Link className="hover:text-ink" href="/compare">Connex vs Sheets + WhatsApp</Link></li>
            <li><Link className="hover:text-ink" href="/security">Security</Link></li>
            <li><Link className="hover:text-ink" href="/demo">Book a demo</Link></li>
            <li><Link className="hover:text-ink" href="/login">Sign in</Link></li>
          </ul>
        </nav>
        <nav aria-label="Legal" className="text-sm">
          <p className="mb-3 font-semibold">Trust</p>
          <ul className="space-y-2 text-mute">
            <li><Link className="hover:text-ink" href="/data-policy">Data sources policy</Link></li>
            <li><Link className="hover:text-ink" href="/privacy">Privacy</Link></li>
            <li><Link className="hover:text-ink" href="/terms">Terms</Link></li>
            <li><Link className="hover:text-ink" href="/dpa">Data processing agreement</Link></li>
            <li><Link className="hover:text-ink" href="/contact">Contact</Link></li>
          </ul>
        </nav>
      </div>
      <div className="border-t border-line-soft">
        <p className="mx-auto max-w-[1200px] px-4 py-5 text-xs text-mute md:px-6">© {year} {siteConfig.companyName || "Connex"}. Connex never scrapes property portals.</p>
      </div>
    </footer>
  );
}
