import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro, Prose } from "@/components/site/prose";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = { title: "Security", description: "How Connex protects your brokerage's data: roles, audit log, encryption, India-region hosting, consent records, export and deletion.", alternates: { canonical: "/security" } };

export default function Security() {
  return (
    <>
      <PageIntro eyebrow="Security" title="Your leads are your business. We treat them that way.">In plain language: what we do, and — just as important — what we don&apos;t claim.</PageIntro>
      <Prose>
        <h2>Who can see what</h2>
        <ul>
          <li><strong>Owners</strong> see everything in their workspace and manage team, settings, exports and the audit log.</li>
          <li><strong>Managers</strong> see the whole team&apos;s leads, reassign, import and see team reports.</li>
          <li><strong>Agents</strong> see only their own leads (plus an optional shared pool), can&apos;t export, and see only their own reports.</li>
          <li>These rules are enforced inside the database (row-level security), not just hidden in the app. Every workspace is isolated from every other; we run automated tests that try to read another workspace&apos;s data through every table and confirm they fail.</li>
          <li><strong>Connex staff</strong> can create and pause workspaces and see usage counts. Our admin console does not show your leads&apos; names, phones or notes.</li>
        </ul>
        <h2>Audit log</h2>
        <p>Sign-ins, failed sign-ins, exports, deletions, reassignments, role changes, stage changes, consent changes, imports and undos, API keys, settings changes and removals of rival listings are recorded permanently. Owners can view and filter the log; nobody can edit it.</p>
        <h2>Encryption and hosting</h2>
        <ul>
          <li>All traffic is encrypted in transit (HTTPS/TLS). Data is encrypted at rest by our database provider.</li>
          <li>Your data is stored in a Supabase project in the Mumbai (India) region.</li>
          <li>Passwords are never stored in readable form. Sign-in attempts are rate-limited. Temporary passwords must be changed at first sign-in.</li>
          <li>API keys are shown once and stored only as a hash. Webhooks are signed.</li>
        </ul>
        <h2>The Contact Ledger can&apos;t be rewritten</h2>
        <p>Call and message entries can&apos;t be edited or deleted by anyone in your workspace. Mistakes are fixed with a linked correction, so the history stays trustworthy.</p>
        <h2>Consent and your data subjects</h2>
        <p>Each lead carries a consent record: how they agreed, which version of your notice they saw, and when. If a lead withdraws consent, WhatsApp and message templates are blocked for that lead. If a person asks to be erased, you request it in Settings and we anonymise their record within 30 days, keeping only anonymous counts.</p>
        <h2>Export and deletion</h2>
        <p>Owners can export the whole workspace (JSON or CSV) at any time — even if access has lapsed. If you leave, request deletion in Settings; we complete it within 30 days. Nothing is ever deleted automatically because a subscription lapsed.</p>
        <h2>If something goes wrong</h2>
        <p>If we discover a personal-data breach affecting your workspace, we will tell you without undue delay and aim to give you a full written report within 72 hours, so you can meet your own obligations as data fiduciary. Our breach process is documented and rehearsed.</p>
        <h2>What we don&apos;t claim</h2>
        <p>Connex is a young product. We do not currently hold ISO 27001, SOC 2 or similar certifications, and we will not say otherwise. Ask us anything — {siteConfig.supportEmail ? <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a> : <Link href="/contact">contact us</Link>}.</p>
        <p>See also the <Link href="/privacy">Privacy notice</Link>, <Link href="/dpa">Data processing agreement</Link> and <Link href="/data-policy">Data sources policy</Link>.</p>
      </Prose>
    </>
  );
}
