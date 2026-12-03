import { fromMinorUnits, CURRENCY_DECIMALS } from "@/modules/journal/trade-calculations";

/**
 * Server-rendered inline-SVG charts (Phase 07) — no charting dependency.
 * Every chart is generated from actual journal rows passed in by the page
 * and carries an accessible text summary. "No data" renders as an honest
 * empty note, never a fabricated axis.
 */

function scaleY(values: number[], height: number): (value: number) => number {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  return (value: number) => height - ((value - min) / span) * height;
}

export function EquityCurveChart({
  points,
  currency,
}: {
  points: { date: string; equityMinor: string }[];
  currency: string;
}) {
  if (points.length < 2) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        The equity curve appears once you have at least one closed trade (and an account with an initial balance).
      </p>
    );
  }
  const decimals = CURRENCY_DECIMALS[currency] ?? 2;
  const values = points.map((point) => Number(fromMinorUnits(BigInt(point.equityMinor), currency)));
  const toY = scaleY(values, 120);
  const width = 560;
  const stepX = width / (points.length - 1);
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${(index * stepX).toFixed(1)},${toY(values[index]!).toFixed(1)}`).join(" ");
  const first = values[0]!;
  const last = values[values.length - 1]!;
  const direction = last >= first ? "up" : "down";
  return (
    <figure>
      <svg viewBox={`0 0 ${width} 140`} className="w-full" role="img" aria-label={`Equity curve from ${points[0]!.date} to ${points[points.length - 1]!.date}: ${direction} trend`}>
        <path d={path} fill="none" stroke="#65D6AC" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <figcaption className="mt-2 text-xs text-muted-foreground">
        Equity from {currency} {first.toFixed(decimals)} to {currency} {last.toFixed(decimals)} across {points.length} points — {direction === "up" ? "net positive" : "net negative"} realized results. Values are your journal&apos;s closed trades only.
      </figcaption>
    </figure>
  );
}

export function DailyPnlBars({
  points,
  currency,
}: {
  points: { date: string; netPnlMinor: bigint; trades: number }[];
  currency: string;
}) {
  if (points.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        No closed trades in the selected period yet.
      </p>
    );
  }
  const decimals = CURRENCY_DECIMALS[currency] ?? 2;
  const width = 560;
  const height = 120;
  const barWidth = Math.max(2, width / points.length - 2);
  const values = points.map((point) => Number(fromMinorUnits(point.netPnlMinor, currency)));
  const maxAbs = Math.max(...values.map((value) => Math.abs(value)), 1);
  const baseline = 60;
  return (
    <figure>
      <svg viewBox={`0 0 ${width} 130`} className="w-full" role="img" aria-label={`Daily realized P&L for ${points.length} trading days`}>
        <line x1="0" x2={width} y1={baseline} y2={baseline} stroke="#28313B" strokeWidth="1" />
        {points.map((point, index) => {
          const value = values[index]!;
          const barHeight = Math.max(1, (Math.abs(value) / maxAbs) * 55);
          const x = index * (barWidth + 2) + 1;
          const y = value >= 0 ? baseline - barHeight : baseline;
          const fill = value >= 0 ? "#65D6AC" : "#F87171";
          return <rect key={point.date} x={x} y={y} width={barWidth} height={barHeight} fill={fill} rx="1" />;
        })}
      </svg>
      <figcaption className="mt-2 text-xs text-muted-foreground">
        Realized net P&L per day ({points.length} day{points.length === 1 ? "" : "s"}; best {currency}{" "}
        {Math.max(...values).toFixed(decimals)}, worst {currency} {Math.min(...values).toFixed(decimals)}). Only closed trades count.
      </figcaption>
    </figure>
  );
}

export function DistributionBars({
  items,
}: {
  items: { bucket: string; count: number }[];
}) {
  if (items.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
        No R-multiples recorded yet — set a planned risk on your trades to build this distribution.
      </p>
    );
  }
  const max = Math.max(...items.map((item) => item.count), 1);
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.bucket} className="flex items-center gap-3 text-sm">
          <span className="w-24 shrink-0 text-muted-foreground">{item.bucket}</span>
          <span className="h-3 flex-1 rounded-full bg-secondary">
            <span
              className="block h-3 rounded-full bg-primary/70"
              style={{ width: `${Math.max(4, (item.count / max) * 100)}%` }}
            />
          </span>
          <span className="w-10 text-right tabular-nums text-foreground">{item.count}</span>
        </li>
      ))}
    </ul>
  );
}

export function BreakdownTable({
  rows,
  currency,
}: {
  rows: { label: string; trades: number; wins: number; losses: number; netPnlMinor: bigint }[];
  currency: string;
}) {
  if (rows.length === 0) {
    return <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">No closed trades to break down yet.</p>;
  }
  const decimals = CURRENCY_DECIMALS[currency] ?? 2;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="py-2 pr-4 font-medium">Name</th>
            <th className="py-2 pr-4 font-medium">Trades</th>
            <th className="py-2 pr-4 font-medium">Win rate</th>
            <th className="py-2 pr-4 font-medium">Net P&L</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const winRate = row.trades > 0 ? ((row.wins / row.trades) * 100).toFixed(0) : "0";
            const net = fromMinorUnits(row.netPnlMinor, currency).toFixed(decimals);
            const positive = row.netPnlMinor > 0n;
            const negative = row.netPnlMinor < 0n;
            return (
              <tr key={row.label} className="border-b border-border/60 last:border-b-0">
                <td className="py-2 pr-4 text-foreground">{row.label}</td>
                <td className="py-2 pr-4 tabular-nums text-muted-foreground">{row.trades}</td>
                <td className="py-2 pr-4 tabular-nums text-muted-foreground">{winRate}%</td>
                <td className={`py-2 pr-4 tabular-nums ${positive ? "text-success" : negative ? "text-destructive" : "text-muted-foreground"}`}>
                  {positive ? "+" : ""}
                  {currency} {net}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
