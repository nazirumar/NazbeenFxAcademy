import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Original brand mark: an abstract candlestick glyph on a brand-tinted tile.
 * No external logo asset required.
 */
export function Logo({
  className,
  href = "/",
  showTagline = true,
}: {
  className?: string;
  href?: string;
  showTagline?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-label="Nazbeen Academy — home"
      className={cn("group flex items-center gap-2.5", className)}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 ring-1 ring-primary/30 transition-colors group-hover:bg-primary/25">
        <svg
          viewBox="0 0 24 24"
          className="size-4.5 text-primary"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          {/* wick + body of two candles, trending up */}
          <path d="M8 3v2.5M8 12.5V21" />
          <rect x="5.75" y="5.5" width="4.5" height="7" rx="1" fill="currentColor" stroke="none" />
          <path d="M16 3v3M16 15v6" />
          <rect x="13.75" y="6" width="4.5" height="9" rx="1" fill="currentColor" stroke="none" />
        </svg>
      </span>
      <span className="flex min-w-0 flex-col leading-none">
        <span className="truncate text-sm font-semibold tracking-tight text-foreground">
          Nazbeen Academy
        </span>
        {showTagline ? (
          <span className="mt-1 hidden text-[10px] font-medium tracking-[0.18em] text-muted-foreground uppercase sm:block">
            Learn the market. Master your process.
          </span>
        ) : null}
      </span>
    </Link>
  );
}
