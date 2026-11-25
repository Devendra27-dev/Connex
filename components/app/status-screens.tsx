import Link from "next/link";
import { Logo } from "@/components/logo";
import { siteConfig, whatsappLink } from "@/site.config";
import { SignOutButton } from "./sign-out-button";

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-16">
      <Logo className="mb-10" />
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-3 space-y-4 text-[15px] text-mute">{children}</div>
    </main>
  );
}

export function ContactConnex() {
  const wa = whatsappLink("Hi, my Connex workspace is paused — can you help?");
  return (
    <div className="flex flex-wrap gap-3 pt-2">
      {wa && <a className="inline-flex h-11 items-center rounded-[5px] bg-ink px-4 text-sm font-semibold text-paper" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp Connex</a>}
      {siteConfig.supportEmail && <a className="inline-flex h-11 items-center rounded-[5px] border border-line px-4 text-sm font-semibold text-ink" href={`mailto:${siteConfig.supportEmail}`}>Email support</a>}
      {!wa && !siteConfig.supportEmail && <Link className="inline-flex h-11 items-center rounded-[5px] border border-line px-4 text-sm font-semibold text-ink" href="/contact">Contact Connex</Link>}
    </div>
  );
}

export function PausedScreen() {
  return (
    <Frame title="Your workspace is paused.">
      <p>Contact Connex to restore access. Nothing has been deleted.</p>
      <ContactConnex />
      <SignOutButton />
    </Frame>
  );
}

export function NoWorkspaceScreen() {
  return (
    <Frame title="You're not part of a workspace yet.">
      <p>Ask your workspace owner to add you, or contact Connex.</p>
      <ContactConnex />
      <SignOutButton />
    </Frame>
  );
}
