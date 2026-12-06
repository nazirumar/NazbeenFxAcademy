import { cn } from "@/lib/utils";
import type { Candle } from "@/modules/market-practice/engine";

/**
 * Dependency-free candlestick chart.
 *
 * Renders ONLY the bars it is given — the caller decides which bars may be
 * revealed, so this component can never leak the future. It draws in a fixed
 * viewBox and scales responsively, and carries a text summary for screen
 * readers plus a title on each candle.
 */

export interface ChartOverlay {
  /** Price level in quote units. */
  price: number;
  label: string;
  tone?: "primary" | "success" | "destructive" | "muted";
}

export interface ChartMarker {
  /** Zero-based index of the revealed candle to annotate. */
  index: number;
  /** Price to pin the marker at. */
  price: number;
  label: string;
  tone?: "success" | "destructive" | "primary";
}

const TONE_STROKE: Record<NonNullable<ChartOverlay["tone"]>, string> = {
  primary: "var(--primary)",
  success: "var(--success)",
  destructive: "var(--destructive)",
  muted: "var(--muted-foreground)",
};

const MARKER_FILL: Record<NonNullable<ChartMarker["tone"]>, string> = {
  success: "var(--success)",
  destructive: "var(--destructive)",
  primary: "var(--primary)",
};

const WIDTH = 760;
const HEIGHT = 340;
const PAD = { top: 16, right: 64, bottom: 28, left: 12 };

const TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function fmtPrice(value: number): string {
  return value.toFixed(5);
}

export function CandleChart({
  candles,
  overlays = [],
  markers = [],
  className,
  ariaLabel,
}: {
  candles: Candle[];
  overlays?: ChartOverlay[];
  markers?: ChartMarker[];
  className?: string;
  ariaLabel?: string;
}) {
  if (candles.length === 0) {
    return (
      <div className={cn("flex h-56 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground", className)}>
        No bars to display.
      </div>
    );
  }

  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const step = plotW / candles.length;
  const bodyW = Math.max(1.5, step * 0.62);

  let min = Infinity;
  let max = -Infinity;
  for (const candle of candles) {
    if (candle.l < min) min = candle.l;
    if (candle.h > max) max = candle.h;
  }
  for (const overlay of overlays) {
    if (overlay.price < min) min = overlay.price;
    if (overlay.price > max) max = overlay.price;
  }
  const span = max - min || 0.0001;
  const padY = span * 0.06;
  const lo = min - padY;
  const hi = max + padY;

  const yFor = (price: number): number => PAD.top + ((hi - price) / (hi - lo)) * plotH;
  const xFor = (index: number): number => PAD.left + (index + 0.5) * step;

  const gridPrices = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * (i + 0.5)) / 5);

  const first = candles[0];
  const last = candles.at(-1);
  const tickEvery = Math.max(1, Math.ceil(candles.length / 6));
  const ticks = candles
    .map((candle, index) => ({ index, at: candle.t }))
    .filter((tick) => tick.index % tickEvery === 0 || tick.index === candles.length - 1);

  const summary = `${candles.length} bars from ${first ? TIME.format(new Date(first.t)) : "—"} to ${last ? TIME.format(new Date(last.t)) : "—"} UTC. Range ${fmtPrice(min)} to ${fmtPrice(max)}.`;

  return (
    <figure className={cn("w-full", className)}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={ariaLabel ?? "Candlestick chart"}
        className="h-auto w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        <title>{summary}</title>

        {gridPrices.map((price) => (
          <g key={`grid-${price}`}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={yFor(price)}
              y2={yFor(price)}
              stroke="var(--border)"
              strokeWidth={0.5}
              strokeDasharray="3 4"
              opacity={0.6}
            />
            <text
              x={WIDTH - PAD.right + 6}
              y={yFor(price) + 3}
              fontSize={9}
              fill="var(--muted-foreground)"
              fontFamily="ui-monospace, monospace"
            >
              {fmtPrice(price)}
            </text>
          </g>
        ))}

        {candles.map((candle, index) => {
          const x = xFor(index);
          const up = candle.c >= candle.o;
          const color = up ? "var(--success)" : "var(--destructive)";
          const bodyTop = yFor(Math.max(candle.o, candle.c));
          const bodyBottom = yFor(Math.min(candle.o, candle.c));
          const bodyHeight = Math.max(1, bodyBottom - bodyTop);
          const title = `${TIME.format(new Date(candle.t))} UTC · O ${fmtPrice(candle.o)} H ${fmtPrice(candle.h)} L ${fmtPrice(candle.l)} C ${fmtPrice(candle.c)}`;
          return (
            <g key={candle.t}>
              <title>{title}</title>
              <line x1={x} x2={x} y1={yFor(candle.h)} y2={yFor(candle.l)} stroke={color} strokeWidth={1} />
              <rect x={x - bodyW / 2} y={bodyTop} width={bodyW} height={bodyHeight} fill={color} rx={0.5} />
            </g>
          );
        })}

        {overlays.map((overlay) => (
          <g key={`overlay-${overlay.label}-${overlay.price}`}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={yFor(overlay.price)}
              y2={yFor(overlay.price)}
              stroke={TONE_STROKE[overlay.tone ?? "muted"]}
              strokeWidth={1}
              strokeDasharray="6 3"
            />
            <text
              x={PAD.left + 4}
              y={yFor(overlay.price) - 3}
              fontSize={9}
              fill={TONE_STROKE[overlay.tone ?? "muted"]}
              fontFamily="ui-monospace, monospace"
            >
              {overlay.label} {fmtPrice(overlay.price)}
            </text>
          </g>
        ))}

        {markers.map((marker) => {
          const index = Math.max(0, Math.min(marker.index, candles.length - 1));
          return (
            <g key={`marker-${marker.label}-${marker.index}`}>
              <circle cx={xFor(index)} cy={yFor(marker.price)} r={4} fill={MARKER_FILL[marker.tone ?? "primary"]} stroke="var(--background)" strokeWidth={1} />
              <text
                x={xFor(index)}
                y={yFor(marker.price) - 8}
                fontSize={9}
                fill={MARKER_FILL[marker.tone ?? "primary"]}
                textAnchor="middle"
                fontFamily="ui-monospace, monospace"
              >
                {marker.label}
              </text>
            </g>
          );
        })}

        {ticks.map((tick) => (
          <text
            key={`tick-${tick.index}`}
            x={xFor(tick.index)}
            y={HEIGHT - 8}
            fontSize={9}
            fill="var(--muted-foreground)"
            textAnchor="middle"
            fontFamily="ui-monospace, monospace"
          >
            {TIME.format(new Date(tick.at))}
          </text>
        ))}
      </svg>
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}
