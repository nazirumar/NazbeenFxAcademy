/**
 * Phase 14 — tiny server-rendered SVG charts. No chart dependency: bar
 * visuals with real axis labels only where they add meaning.
 */
export function MiniBars({ points, label, unit }: { points: { bucket: string; value: number }[]; label: string; unit: string }) {
  const max = Math.max(1, ...points.map((point) => point.value));
  const width = Math.max(points.length * 14, 60);
  const height = 72;
  return (
    <figure className="rounded-xl border border-border bg-surface p-4">
      <figcaption className="text-xs text-muted-foreground">{label} <span aria-hidden>·</span> {unit}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}: ${points.length} day(s)`} className="mt-2 w-full" preserveAspectRatio="none" style={{ maxHeight: 96 }}>
        {points.map((point, index) => {
          const barHeight = Math.round((point.value / max) * (height - 18));
          return (
            <g key={point.bucket}>
              <rect x={index * 14 + 2} y={height - 14 - barHeight} width={10} height={Math.max(barHeight, point.value > 0 ? 2 : 0)} rx={1.5} className="fill-primary/70" />
              {point.value > 0 ? <text x={index * 14 + 7} y={height - 16 - barHeight} fontSize={7} textAnchor="middle" className="fill-muted">{point.value}</text> : null}
            </g>
          );
        })}
        <text x={0} y={height - 2} fontSize={7} className="fill-muted">{points[0]?.bucket.slice(5)}</text>
        <text x={width - 30} y={height - 2} fontSize={7} className="fill-muted">{points[points.length - 1]?.bucket.slice(5)}</text>
      </svg>
    </figure>
  );
}

export function Money({ minor, currency }: { minor: number; currency: string }) {
  return <span className="tabular-nums">{(minor / 100).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency}</span>;
}
