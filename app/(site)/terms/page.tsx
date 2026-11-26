import type { Metadata } from "next";
import Link from "next/link";
import { DraftBanner, PageIntro, Prose, placeholder } from "@/components/site/prose";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = { title: "Terms of service", description: "The terms for using Connex during the pilot period.", alternates: { canonical: "/terms" } };

export default function Terms() {
  const company = placeholder(siteConfig.companyName, "Company legal name");
  const city = placeholder(siteConfig.governingLawCity, "City");
  return (
    <>
      <DraftBanner />
      <PageIntro eyebrow="Terms" title="Terms of service (pilot)">Version 0 · {siteConfig.legalVersionDate}</PageIntro>
      <Prose>
        <h2>1. The agreement</h2>
        <p>These terms are between {company} (“Connex”) and the brokerage that signs up (“Customer”). They apply to everyone the Customer gives access to. Accepting them electronically — or using Connex after receiving login details — forms a binding agreement under the Information Technology Act, 2000. Commercial terms (fees, seats, period) are agreed separately in writing.</p>
        <h2>2. The service</h2>
        <p>Connex provides a web application for managing leads, contact history, follow-ups, site visits, rival-listing notes, quotes and reports. We aim to keep it available and will tell you about planned maintenance. During the pilot, features may change; we will not remove your data or your ability to export it.</p>
        <h2>3. Accounts and access</h2>
        <p>Workspaces are created by Connex. The Customer&apos;s owner manages their team and is responsible for keeping passwords confidential and for what their users do. Seat limits and access periods are as agreed. If access expires the workspace becomes read-only; if it is paused, users can&apos;t sign in. In neither case is data deleted.</p>
        <h2>4. Your data</h2>
        <p>The Customer owns all data it puts into Connex. We process it only to provide the service, as described in the <Link href="/dpa">Data Processing Agreement</Link>, which forms part of these terms. The Customer is the Data Fiduciary for its leads and is responsible for having a lawful basis (including consent where required) to contact them.</p>
        <h2>5. Rival-listing data</h2>
        <p>The Customer may only enter rival-listing facts from sources allowed by our <Link href="/data-policy">Data Sources Policy</Link>. The Customer will not scrape or bulk-copy any website, will not enter personal data of sellers or owners, and will not use Connex to republish third-party content. Connex does not verify entries and is not responsible for their accuracy. If the Customer enables the “Portal (manual)” source, it accepts the associated risk under the relevant portal&apos;s terms. We may remove entries that breach the policy or that we receive a valid takedown request for.</p>
        <h2>6. Acceptable use</h2>
        <p>No unlawful use, spam, unsolicited bulk messaging, attempts to access other workspaces, reverse engineering, or overloading the service. Connex does not send WhatsApp or SMS messages for you; messages are sent by your team from their own apps.</p>
        <h2>7. Quotes and reports</h2>
        <p>Quotes with evidence are based on market observations entered by the Customer and are not valuations or guarantees. Reports reflect the data entered.</p>
        <h2>8. Confidentiality and security</h2>
        <p>Each party keeps the other&apos;s confidential information confidential. Connex maintains reasonable security safeguards as described on our <Link href="/security">Security</Link> page.</p>
        <h2>9. Ending the agreement</h2>
        <p>Either party may end the agreement with 30 days&apos; written notice, or immediately for material breach not fixed within 15 days. On ending, the Customer can export its data; on request, we delete the workspace within 30 days of the request or of the end date, whichever is later.</p>
        <h2>10. Liability</h2>
        <p>The service is provided with reasonable care and skill. To the extent permitted by law, neither party is liable for indirect or consequential loss or lost profits, and each party&apos;s total liability in any 12 months is capped at the fees paid by the Customer to Connex in that period. Nothing limits liability that cannot be limited by law.</p>
        <h2>11. Governing law</h2>
        <p>These terms are governed by the laws of India. Courts at {city} have exclusive jurisdiction.</p>
        <h2>12. Contact</h2>
        <p>{siteConfig.supportEmail ? <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a> : <Link href="/contact">Contact us</Link>}</p>
      </Prose>
    </>
  );
}
