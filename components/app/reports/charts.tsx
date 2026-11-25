"use client";
import * as React from "react";
import Link from "next/link";
import { Info } from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import { cn } from "@/lib/utils";

/** Horizontal bar list: label · bar · value. Accessible (values are text, bars are decorative). */
export function BarList({ items, format = (n) => String(n), max, highlight }: {
  items: Array<{ key: string; label: React.ReactNode; value: number; href?: string; sub?: React.ReactNode }>;
  format?: (n: number) => string; max?: number; highlight?: (key: string) => boolean;
}) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-2.5">
      {items.map((i) => {
        const row = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium">{i.label}</span>
              <span className="tabular shrink-0 font-semibold">{format(i.value)}{i.sub && <span className="ml-1 text-xs font-normal text-mute">{i.sub}</span>}</span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-[2px] bg-wash" aria-hidden>
              <div className={cn("h-full rounded-[2px]", highlight?.(i.key) ? "bg-red" : "bg-ink")} style={{ width: `${Math.max(i.value > 0 ? 2 : 0, (i.value / m) * 100)}%` }} />
            </div>
          </>
        );
        return <li key={i.key}>{i.href ? <Link href={i.href} className="block rounded hover:bg-[#fafafa]">{row}</Link> : row}</li>;
      })}
    </ul>
  );
}

/** Small column chart for daily trends. */
export function Columns({ points, format = (n) => String(n), label }: { points: Array<{ x: string; y: number | null }>; format?: (n: number) => string; label: string }) {
  const max = Math.max(1, ...points.map((p) => p.y ?? 0));
  return (
    <figure>
      <div className="flex h-32 items-end gap-[2px]" role="img" aria-label={label}>
        {points.map((p) => (
          <div key={p.x} className="group relative flex-1" style={{ height: "100%" }}>
            <div className="absolute inset-x-0 bottom-0 rounded-t-[2px] bg-ink group-hover:bg-red" style={{ height: `${((p.y ?? 0) / max) * 100}%` }} title={`${p.x}: ${p.y === null ? "—" : format(p.y)}`} />
          </div>
        ))}
      </div>
      <figcaption className="mt-1 flex justify-between text-[11px] text-mute"><span>{points[0]?.x}</span><span>{points.at(-1)?.x}</span></figcaption>
    </figure>
  );
}

export function Definition({ children }: { children: React.ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="inline-flex size-7 items-center justify-center rounded-full text-mute hover:bg-wash hover:text-ink" aria-label="How this is calculated"><Info className="size-4" aria-hidden /></button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={6} className="z-50 max-w-sm rounded-[6px] border border-line bg-paper p-3 text-sm shadow-xl">{children}</Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function DataTable({ columns, rows, caption }: { columns: Array<{ key: string; label: string; align?: "right" }>; rows: Array<Record<string, React.ReactNode>>; caption: string }) {
  return (
    <div className="overflow-x-auto rounded-[6px] border border-line">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-line bg-wash text-[12px] uppercase tracking-wide text-mute">
          <tr>{columns.map((c) => <th key={c.key} scope="col" className={cn("whitespace-nowrap px-3 py-2.5 font-semibold", c.align === "right" && "text-right")}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line-soft last:border-0">
              {columns.map((c) => <td key={c.key} className={cn("px-3 py-2.5", c.align === "right" && "tabular text-right")}>{r[c.key] ?? "—"}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
