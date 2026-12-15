import Image from "next/image";
import type { ReactElement } from "react";
import { COURSE_COVERS } from "@/config/visual-assets";
import { cn } from "@/lib/utils";

/**
 * Brand-colored course covers from the manual visual suite, with the original
 * deterministic SVG artwork retained as a fallback for unknown slugs. No stock
 * photography, fake screenshots or performance implications.
 */

type CoverVariant = "candles" | "structure" | "zones" | "liquidity" | "shield" | "blueprint";

const VARIANTS: readonly CoverVariant[] = [
  "candles",
  "structure",
  "zones",
  "liquidity",
  "shield",
  "blueprint",
];

function variantForSlug(slug: string): CoverVariant {
  let hash = 0;
  for (let i = 0; i < slug.length; i++) {
    hash = (hash * 31 + slug.charCodeAt(i)) % 1000;
  }
  return VARIANTS[hash % VARIANTS.length] as CoverVariant;
}

function CandlesArt() {
  return (
    <g>
      {[
        { x: 30, o: 100, c: 78 },
        { x: 58, o: 78, c: 92 },
        { x: 86, o: 92, c: 62 },
        { x: 114, o: 62, c: 74 },
        { x: 142, o: 74, c: 44 },
        { x: 170, o: 44, c: 58 },
        { x: 198, o: 58, c: 34 },
      ].map(({ x, o, c }, index) => {
        const up = c < o;
        const top = Math.min(o, c);
        const height = Math.abs(c - o) || 3;
        return (
          <g key={index}>
            <line
              x1={x + 6}
              y1={top - 9}
              x2={x + 6}
              y2={top + height + 9}
              stroke="currentColor"
              strokeOpacity={up ? 0.7 : 0.35}
            />
            <rect
              x={x}
              y={top}
              width="12"
              height={height}
              rx="2.5"
              fill="currentColor"
              fillOpacity={up ? 0.8 : 0.3}
            />
          </g>
        );
      })}
    </g>
  );
}

function StructureArt() {
  return (
    <g>
      <path
        d="M16 120 L48 92 L76 104 L108 66 L136 82 L168 44 L200 58 L232 30"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {[
        { x: 48, y: 92 },
        { x: 108, y: 66 },
        { x: 168, y: 44 },
      ].map((point, index) => (
        <circle key={index} cx={point.x} cy={point.y} r="4" fill="currentColor" />
      ))}
    </g>
  );
}

function ZonesArt() {
  return (
    <g>
      <rect x="16" y="30" width="216" height="18" rx="4" fill="currentColor" fillOpacity="0.25" />
      <rect x="16" y="58" width="216" height="12" rx="4" fill="currentColor" fillOpacity="0.12" />
      <path
        d="M16 110 C 60 100, 90 70, 124 66 S 200 44, 232 38"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeDasharray="5 6"
        strokeLinecap="round"
      />
    </g>
  );
}

function LiquidityArt() {
  return (
    <g>
      <line
        x1="16"
        y1="36"
        x2="232"
        y2="36"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray="8 6"
        strokeOpacity="0.7"
      />
      <line
        x1="16"
        y1="112"
        x2="232"
        y2="112"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray="8 6"
        strokeOpacity="0.7"
      />
      <path
        d="M40 112 C 70 90, 84 78, 108 76 S 150 42, 180 38 L 200 38"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {[112, 36].map((y, index) => (
        <circle key={index} cx="200" cy={y} r="5" fill="currentColor" fillOpacity="0.8" />
      ))}
    </g>
  );
}

function ShieldArt() {
  return (
    <g>
      <path
        d="M124 22 L186 44 L186 84 C186 112 158 130 124 138 C90 130 62 112 62 84 L62 44 Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M100 82 L118 100 L152 64"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

function BlueprintArt() {
  return (
    <g stroke="currentColor" strokeWidth="2">
      <rect x="30" y="26" width="188" height="96" rx="8" fill="none" strokeOpacity="0.5" />
      <line x1="30" y1="52" x2="218" y2="52" strokeOpacity="0.4" />
      <line x1="92" y1="52" x2="92" y2="122" strokeOpacity="0.4" />
      <line x1="156" y1="52" x2="156" y2="122" strokeOpacity="0.4" />
      <circle cx="61" cy="88" r="10" fill="currentColor" fillOpacity="0.5" stroke="none" />
      <path d="M124 96 L142 76 L162 96" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

const ART: Record<CoverVariant, () => ReactElement> = {
  candles: CandlesArt,
  structure: StructureArt,
  zones: ZonesArt,
  liquidity: LiquidityArt,
  shield: ShieldArt,
  blueprint: BlueprintArt,
};

export function CourseCover({
  slug,
  title,
  className,
}: {
  slug: string;
  title: string;
  className?: string;
}) {
  const Art = ART[variantForSlug(slug)] ?? CandlesArt;
  const src = COURSE_COVERS[slug];
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-border bg-card",
        src && "aspect-[16/10]",
        className,
      )}
    >
      {src ? (
        <Image
          src={src}
          alt={`Abstract cover artwork for the ${title} course plan`}
          fill
          sizes="(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 30vw"
          className="object-cover"
        />
      ) : (
        <div className="h-full w-full p-5">
          <svg
            viewBox="0 0 248 152"
            className="h-full w-full text-primary"
            role="img"
            aria-label={`Illustrative cover artwork for the ${title} course plan`}
          >
            <Art />
          </svg>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_60%_at_80%_10%,--alpha(var(--color-primary)/10%),transparent_70%)]"
      />
    </div>
  );
}
