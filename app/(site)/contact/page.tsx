import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro, Prose } from "@/components/site/prose";
import { siteConfig, whatsappLink } from "@/site.config";

export const metadata: Metadata = { title: "Contact", description: "Contact Connex for support, demos, privacy requests or takedowns.", alternates: { canonical: "/contact" } };

export default function Contact() {
  const wa = whatsappLink("Hi Connex,");
  const anything = siteConfig.supportEmail || wa || siteConfig.phone;
  return (
    <>
      <PageIntro eyebrow="Contact" title="Talk to a person.">Connex is set up personally for every brokerage. Reach us the way that suits you.</PageIntro>
      <Prose>
        {siteConfig.companyName && <p><strong>{siteConfig.companyName}</strong>{siteConfig.city ? `, ${siteConfig.city}` : ""}</p>}
        <ul>
          {wa && <li>WhatsApp: <a href={wa} target="_blank" rel="noopener noreferrer">message us</a></li>}
          {siteConfig.phone && <li>Phone: <a href={`tel:${siteConfig.phone.replace(/\s/g, "")}`}>{siteConfig.phone}</a></li>}
          {siteConfig.supportEmail && <li>Support: <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a></li>}
          {!anything && <li>Use the <Link href="/demo">demo request form</Link> and we&apos;ll get back to you.</li>}
        </ul>
        <h2>Grievance officer (DPDP Act)</h2>
        <p>{siteConfig.grievanceContact || "Details will be published here before general availability. Until then, please use the demo request form."}</p>
        <h2>Customers</h2>
        <p>Signed-in owners can request data exports, erasure and workspace deletion from <strong>Settings → Data &amp; privacy</strong>.</p>
        <h2>Rival-listing takedowns</h2>
        <p>Use the form on the <Link href="/data-policy#takedown">Data sources policy</Link> page. We respond within 72 hours.</p>
      </Prose>
    </>
  );
}
