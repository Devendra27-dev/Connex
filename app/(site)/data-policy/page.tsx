import type { Metadata } from "next";
import { DraftBanner, PageIntro, Prose } from "@/components/site/prose";
import { TakedownForm } from "./takedown-form";

export const metadata: Metadata = { title: "Data sources policy", description: "How rival-listing data gets into Connex: typed by people from lawful sources, never scraped. Takedown requests within 72 hours.", alternates: { canonical: "/data-policy" } };

export default function DataPolicy() {
  return (
    <>
      <DraftBanner />
      <PageIntro eyebrow="Data sources policy" title="Rival prices in Connex are typed by people. Never scraped.">How the competitor board is filled, what it may contain, and how an agency can ask us to remove an entry.</PageIntro>
      <Prose>
        <h2>The rule</h2>
        <p>Connex never scrapes, crawls or automatically imports data from property portals or any other website — in any version of the product. No part of Connex fetches third-party pages. Rival listings are business facts entered by a brokerage&apos;s own team, from sources they are allowed to use.</p>
        <h2>What an entry may contain</h2>
        <p>Only: the rival agency&apos;s name, property type, BHK, area, micro-location, asking price, the date it was seen, the type of source, and a short note. There are no fields for seller or owner names, phone numbers, listing descriptions, photos or links — the product does not let anyone store them.</p>
        <h2>Allowed sources</h2>
        <h3>Green — always allowed</h3>
        <ul>
          <li><strong>Own observation</strong>: what the brokerage saw or heard itself — on site visits, on hoardings, on calls, or in a broker&apos;s WhatsApp circular they received.</li>
          <li><strong>Client provided</strong>: a buyer or seller told them the price.</li>
          <li><strong>Partner</strong>: another broker who agreed in writing to share.</li>
          <li><strong>Licensed</strong>: data the brokerage has a licence to use.</li>
          <li><strong>Public register</strong>: RERA or another government register, within that register&apos;s terms.</li>
        </ul>
        <h3>Amber — off by default, India only</h3>
        <p><strong>Portal (manual)</strong>: a person types the facts above from a publicly visible listing. Never copying descriptions, photos, listing text, seller details or links, never bulk-copying a portal. A workspace owner must switch this on and accept these conditions; portal terms may still restrict it and the brokerage accepts that risk. It is not available for workspaces outside India and these entries are never used outside the brokerage&apos;s own workspace.</p>
        <h3>Red — never</h3>
        <ul>
          <li>Automated scraping, crawlers or headless browsers; anything behind a login.</li>
          <li>Personal data of sellers or owners.</li>
          <li>Republishing portal content, or buying scraped lists.</li>
        </ul>
        <h2>Honest freshness</h2>
        <p>Every entry shows when it was seen and where it came from. Entries older than 30 days turn grey and are left out of price bands and quotes by default. We do not call any of this &quot;real-time&quot;.</p>
        <h2 id="takedown">Ask for an entry to be removed</h2>
        <p>If you are an agency and believe an entry about your listing is wrong or shouldn&apos;t be there, tell us below. We aim to remove or correct it within 72 hours and will reply to you. Workspace managers can also remove entries themselves at any time.</p>
        <TakedownForm />
      </Prose>
    </>
  );
}
