"use client";
import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { AlertTriangle, Lock, WifiOff } from "lucide-react";

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "red" | "ink" | "green" | "amber" | "muted" | "outline";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-[4px] px-2 text-[12px] font-semibold",
        tone === "neutral" && "bg-wash text-ink",
        tone === "red" && "bg-red text-paper",
        tone === "ink" && "bg-ink text-paper",
        tone === "green" && "bg-[#e6f3ec] text-green",
        tone === "amber" && "bg-[#fbf1dc] text-amber",
        tone === "muted" && "bg-wash text-mute",
        tone === "outline" && "border border-line text-ink",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StageChip({ label, kind, stageKey }: { label: string; kind?: string; stageKey?: string }) {
  const tone = stageKey === "negotiation" ? "red" : kind === "won" ? "green" : kind === "lost" || kind === "dormant" ? "muted" : "neutral";
  return <Badge tone={tone}>{label}</Badge>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton h-4", className)} aria-hidden />;
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
  icon,
}: {
  title: string;
  body?: React.ReactNode;
  action?: { label: string; href?: string; onClick?: () => void };
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[6px] border border-dashed border-line px-6 py-10 text-center">
      {icon && <div className="mb-3 text-mute">{icon}</div>}
      <p className="text-[15px] font-semibold">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-mute">{body}</p>}
      {action &&
        (action.href ? (
          <Button asChild className="mt-4" size="sm">
            <Link href={action.href}>{action.label}</Link>
          </Button>
        ) : (
          <Button className="mt-4" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center rounded-[6px] border border-red/30 bg-[#fff6f5] px-6 py-8 text-center">
      <AlertTriangle className="mb-2 size-6 text-red" aria-hidden />
      <p className="font-semibold">Couldn&apos;t load this</p>
      <p className="mt-1 max-w-sm text-sm text-mute">{message}</p>
      {onRetry && (
        <Button className="mt-4" size="sm" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function NoPermission({ what = "this page" }: { what?: string }) {
  return (
    <div className="flex flex-col items-center rounded-[6px] border border-line px-6 py-10 text-center">
      <Lock className="mb-2 size-6 text-mute" aria-hidden />
      <p className="font-semibold">You don&apos;t have access to {what}</p>
      <p className="mt-1 max-w-sm text-sm text-mute">Ask your workspace owner if you need it.</p>
    </div>
  );
}

export function OfflineNote() {
  return (
    <p className="flex items-center gap-2 text-xs text-mute">
      <WifiOff className="size-3.5" aria-hidden /> Offline — showing the last saved copy
    </p>
  );
}

export function PageHeader({
  title,
  eyebrow,
  actions,
  sub,
}: {
  title: React.ReactNode;
  eyebrow?: string;
  actions?: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] md:text-[28px]">{title}</h1>
        {sub && <p className="mt-1 text-sm text-mute">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("rounded-[6px] border border-line bg-paper", className)} {...props}>
      {children}
    </div>
  );
}

export function StatTile({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "red" }) {
  return (
    <div className="min-w-0 px-4 py-4">
      <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-paper/60">{label}</p>
      <p className={cn("tabular mt-1 text-[28px] font-semibold leading-none", tone === "red" ? "text-[#ff4d47]" : "text-paper")}>{value}</p>
      {sub && <p className="mt-1 text-xs text-paper/60">{sub}</p>}
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  items: Array<{ value: T; label: React.ReactNode; count?: number }>;
  className?: string;
}) {
  return (
    <div role="tablist" className={cn("flex gap-1 overflow-x-auto border-b border-line", className)}>
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          type="button"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            "-mb-px flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors",
            value === it.value ? "border-red text-ink" : "border-transparent text-mute hover:text-ink",
          )}
        >
          {it.label}
          {typeof it.count === "number" && <span className="tabular rounded bg-wash px-1.5 text-xs text-mute">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T | null;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-10 rounded-[5px] border px-3 text-sm font-medium transition-colors",
            value === o.value ? "border-ink bg-ink text-paper" : "border-line bg-paper hover:bg-wash",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
