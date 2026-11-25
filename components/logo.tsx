import { cn } from "@/lib/utils";

/** Black rounded square with an inner 2px frame (white top/left, red right/bottom) + "connex" + red dot. */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" className={className} aria-hidden>
      <rect width="28" height="28" rx="5" fill="#0A0A0A" />
      <path d="M8 20V8h12" stroke="#FFFFFF" strokeWidth="2" fill="none" />
      <path d="M20 8v12H8" stroke="#E10600" strokeWidth="2" fill="none" />
    </svg>
  );
}

export function Logo({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className={cn("text-[19px] font-bold tracking-[-0.03em]", inverted ? "text-paper" : "text-ink")}>
        connex<span className="text-red">.</span>
      </span>
    </span>
  );
}
