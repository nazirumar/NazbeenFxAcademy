import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Brand mark: an abstract candlestick glyph by default, or a registered media
 * asset selected in Admin → Brand. Media ids are resolved to the private
 * /api/media/[id] route; no arbitrary URL or script is ever rendered.
 */
export function Logo({
  className,
  href = "/",
  showTagline = true,
  name = "Nazbeen Academy",
  tagline = "Learn the market. Master your process.",
  mediaId,
  darkMediaId,
}: {
  className?: string;
  href?: string;
  showTagline?: boolean;
  name?: string;
  tagline?: string;
  mediaId?: string | null;
  darkMediaId?: string | null;
}) {
  return (
    <Link
      href={href}
      aria-label={`${name} — home`}
      className={cn("group flex items-center gap-2.5", className)}
    >
      {mediaId ? (
        <>
          <Image
            src={`/api/media/${mediaId}`}
            alt={`${name} logo`}
            width={128}
            height={48}
            unoptimized
            className={cn("size-8 shrink-0 rounded-lg object-contain", darkMediaId && "dark:hidden")}
          />
          {darkMediaId ? (
            <Image
              src={`/api/media/${darkMediaId}`}
              alt={`${name} logo`}
              width={128}
              height={48}
              unoptimized
              className="hidden size-8 shrink-0 rounded-lg object-contain dark:block"
            />
          ) : null}
        </>
      ) : (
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
      )}
      <span className="flex min-w-0 flex-col leading-none">
        <span className="truncate text-sm font-semibold tracking-tight text-foreground">
          {name}
        </span>
        {showTagline ? (
          <span className="mt-1 hidden text-[10px] font-medium tracking-[0.18em] text-muted-foreground uppercase sm:block">
            {tagline}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
