"use client";
import * as React from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/#product", label: "Product" },
  { href: "/#pipeline", label: "Pipeline" },
  { href: "/#intel", label: "Competitor Intel" },
  { href: "/#who", label: "Who it's for" },
];

export function SiteHeader() {
  const [open, setOpen] = React.useState(false);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); buttonRef.current?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-ink focus:px-3 focus:py-2 focus:text-paper">Skip to content</a>
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-4 md:px-6">
        <Link href="/" aria-label="Connex home" onClick={() => setOpen(false)}><Logo /></Link>
        <nav aria-label="Main" className="ml-auto hidden items-center gap-1 md:flex">
          {NAV.map((n) => <Link key={n.href} href={n.href} className="rounded-[5px] px-3 py-2 text-[14px] font-medium text-ink/80 hover:text-ink">{n.label}</Link>)}
          <Link href="/login" className="rounded-[5px] px-3 py-2 text-[14px] font-medium text-ink/80 hover:text-ink">Sign in</Link>
          <Link href="/demo" className="ml-2 inline-flex h-10 items-center rounded-[5px] bg-red px-4 text-[14px] font-semibold text-paper hover:bg-red-hover">Book a demo</Link>
        </nav>
        <button ref={buttonRef} type="button" className="ml-auto inline-flex size-11 items-center justify-center rounded-[5px] md:hidden" aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((o) => !o)}>
          {open ? <X className="size-6" aria-hidden /> : <Menu className="size-6" aria-hidden />}
        </button>
      </div>
      <nav id="mobile-nav" aria-label="Main" className={cn("border-t border-line px-4 pb-4 md:hidden", !open && "hidden")}>
        {NAV.map((n) => <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="flex h-12 items-center border-b border-line-soft text-[15px] font-medium">{n.label}</Link>)}
        <Link href="/login" onClick={() => setOpen(false)} className="flex h-12 items-center border-b border-line-soft text-[15px] font-medium">Sign in</Link>
        <Link href="/demo" onClick={() => setOpen(false)} className="mt-3 flex h-12 items-center justify-center rounded-[5px] bg-red text-[15px] font-semibold text-paper">Book a demo</Link>
      </nav>
    </header>
  );
}
