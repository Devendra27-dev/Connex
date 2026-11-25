"use client";
import * as React from "react";
import Link from "next/link";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  React.useEffect(() => { /* errors are surfaced to the user; no PII is logged */ }, [error]);
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-lg flex-col justify-center px-6 py-16">
      <p className="eyebrow">Error</p>
      <h1 className="mt-3 text-[28px] font-semibold tracking-[-0.02em]">Something went wrong.</h1>
      <p className="mt-2 text-mute">Your data is safe. Try again, or go back to Today.{error.digest ? ` (ref ${error.digest})` : ""}</p>
      <div className="mt-6 flex gap-3">
        <button type="button" onClick={reset} className="inline-flex h-11 items-center rounded-[5px] bg-ink px-4 text-sm font-semibold text-paper">Try again</button>
        <Link href="/app" className="inline-flex h-11 items-center rounded-[5px] border border-line px-4 text-sm font-semibold">Go to Today</Link>
      </div>
    </main>
  );
}
