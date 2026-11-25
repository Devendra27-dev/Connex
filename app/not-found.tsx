import Link from "next/link";
import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-16">
      <Link href="/" aria-label="Connex home"><Logo /></Link>
      <p className="eyebrow mt-12">404</p>
      <h1 className="mt-3 text-[32px] font-semibold tracking-[-0.02em]">This page doesn&apos;t exist.</h1>
      <p className="mt-2 text-mute">The link may be old, or the page was moved.</p>
      <div className="mt-6 flex gap-3">
        <Link href="/" className="inline-flex h-11 items-center rounded-[5px] bg-ink px-4 text-sm font-semibold text-paper">Go home</Link>
        <Link href="/app" className="inline-flex h-11 items-center rounded-[5px] border border-line px-4 text-sm font-semibold">Open the app</Link>
      </div>
    </main>
  );
}
