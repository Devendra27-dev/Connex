import type { Metadata } from "next";
import Link from "next/link";
import { DraftBanner, PageIntro, Prose, placeholder } from "@/components/site/prose";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = { title: "Privacy notice", description: "How Connex handles personal data — as a processor for brokerages and for its own website visitors.", alternates: { canonical: "/privacy" } };

export default function Privacy() {
  const company = placeholder(siteConfig.companyName, "Company legal name");
  return (
    <>
      <DraftBanner />
      <PageIntro eyebrow="Privacy" title="Privacy notice">Version 0 · {siteConfig.legalVersionDate}</PageIntro>
      <Prose>
        <h2>1. Who we are</h2>
        <p>Connex is operated by {company} (“Connex”, “we”). This notice explains how we handle personal data in two different roles.</p>
        <h2>2. Data in our customers&apos; workspaces — we are a processor</h2>
        <p>Brokerages (our customers) use Connex to manage their own leads: names, phone numbers, emails, requirements, budgets, contact history, site visits and consent records. For that data the <strong>brokerage is the Data Fiduciary</strong> (controller) and decides why and how it is used. <strong>Connex is a Data Processor</strong>: we process it only to run the service for that brokerage, on their documented instructions, under our <Link href="/dpa">Data Processing Agreement</Link>.</p>
        <p>If you are a property buyer or seller and want to access, correct or erase data a brokerage holds about you, contact that brokerage first. We will help them respond. If you can&apos;t reach them, write to our grievance contact below and we will pass your request on.</p>
        <h2>3. Data we control</h2>
        <ul>
          <li><strong>Demo requests</strong>: name, brokerage, city, team size, phone/WhatsApp, preferred time and message — used only to arrange and follow up a demo. Kept for up to 24 months, or until you ask us to delete it.</li>
          <li><strong>Account data</strong> for people who sign in: name, email, role and sign-in records, used to provide and secure the service.</li>
          <li><strong>Takedown requests</strong> about rival-listing entries: your name, contact and message, used to handle the request.</li>
          <li><strong>Security logs</strong>: an anonymised (hashed) network identifier is used for rate limiting; it is not stored in readable form.</li>
        </ul>
        <p>We do not sell personal data, do not use third-party advertising or analytics trackers on this website, and do not buy contact lists.</p>
        <h2>4. Where data is stored</h2>
        <p>Data is stored with our database provider (Supabase) in its Mumbai, India region, and the website is served by our hosting provider. Optional email delivery (for owner digests) uses an email provider only if the brokerage has it switched on. A current list of sub-processors is available on request.</p>
        <h2>5. Security</h2>
        <p>Encryption in transit and at rest, role-based access enforced in the database, an audit log, rate-limited sign-in and hashed API keys. See <Link href="/security">Security</Link>.</p>
        <h2>6. Retention and deletion</h2>
        <p>Workspace data is kept while the customer uses Connex. When a customer asks us to delete their workspace, we anonymise it within 30 days. Erasure requests for an individual lead are completed within 30 days. Backups roll off on our provider&apos;s schedule.</p>
        <h2>7. Your rights</h2>
        <p>Under India&apos;s Digital Personal Data Protection Act, 2023 and its Rules, you may ask for information about, correction of and erasure of your personal data, withdraw consent, and nominate someone to act for you. Children&apos;s data is not knowingly collected.</p>
        <h2>8. Breaches</h2>
        <p>If a personal-data breach occurs, we inform affected customers without undue delay and provide a detailed report within 72 hours, and help them notify the Data Protection Board and affected people where required.</p>
        <h2>9. Grievance officer</h2>
        <p>{placeholder(siteConfig.grievanceContact, "Grievance officer name and contact")}{siteConfig.supportEmail ? <> · <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a></> : null}</p>
        <h2>10. Changes</h2>
        <p>We will post changes here with a new version date and tell customers about material changes in advance.</p>
      </Prose>
    </>
  );
}
