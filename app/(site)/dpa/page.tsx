import type { Metadata } from "next";
import { DraftBanner, PageIntro, Prose, placeholder } from "@/components/site/prose";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = { title: "Data processing agreement", description: "Connex's processor commitments to brokerages under India's DPDP Act.", alternates: { canonical: "/dpa" } };

export default function Dpa() {
  const company = placeholder(siteConfig.companyName, "Company legal name");
  return (
    <>
      <DraftBanner />
      <PageIntro eyebrow="DPA" title="Data processing agreement">Version 0 · {siteConfig.legalVersionDate} · forms part of the Terms of service</PageIntro>
      <Prose>
        <h2>1. Roles</h2>
        <p>The Customer (the brokerage) is the <strong>Data Fiduciary</strong> for personal data of its leads, contacts and staff entered into Connex. {company} (“Connex”) is the <strong>Data Processor</strong> and processes that data only on the Customer&apos;s behalf.</p>
        <h2>2. Scope</h2>
        <p><strong>Subjects:</strong> property buyers, sellers and tenants who enquire with the Customer; the Customer&apos;s users. <strong>Data:</strong> names, phone numbers, emails, requirements and budgets, contact history and notes, site visits, consent records, and user account data. <strong>Purpose:</strong> providing Connex (lead management, reminders, reports, quotes). <strong>Duration:</strong> the term of the agreement plus up to 30 days for deletion.</p>
        <h2>3. Connex&apos;s commitments</h2>
        <ol>
          <li>Process personal data only on the Customer&apos;s documented instructions (the product configuration and these terms), and never for our own purposes such as advertising or resale.</li>
          <li>Ensure staff with access are bound by confidentiality, and give staff no default access to lead contents.</li>
          <li>Maintain reasonable security safeguards: encryption in transit and at rest, database-enforced role-based access, workspace isolation, audit logging, rate limiting and backups.</li>
          <li>Notify the Customer of a personal-data breach without undue delay, provide a detailed report within 72 hours and assist with notifications to the Data Protection Board and affected people.</li>
          <li>Help the Customer respond to data-principal requests (access, correction, erasure, consent withdrawal) through product features — export, consent records and erasure requests — and on request.</li>
          <li>At the end of the agreement, or on request, delete or anonymise the Customer&apos;s personal data within 30 days, after the Customer has had the chance to export it.</li>
          <li>Host data in India (Mumbai region) and inform the Customer before changing region or adding a sub-processor that handles lead data.</li>
          <li>Make available information reasonably needed to demonstrate compliance.</li>
        </ol>
        <h2>4. Sub-processors</h2>
        <p>Database and authentication: Supabase (Mumbai region). Application hosting: Vercel. Optional transactional email (digests), only if enabled: the configured email provider. The current list is available on request.</p>
        <h2>5. The Customer&apos;s commitments</h2>
        <p>The Customer is responsible for giving notice to and obtaining consent from its leads where required, recording consent accurately in Connex, honouring withdrawals, and entering rival-listing data only in line with the Data Sources Policy.</p>
        <h2>6. Liability</h2>
        <p>As set out in the Terms of service.</p>
      </Prose>
    </>
  );
}
