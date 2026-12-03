import { fromMinorUnits, CURRENCY_DECIMALS } from "@/modules/journal/trade-calculations";
import { cn } from "@/lib/utils";

/** Readable, color-consistent P&L presentation from integer minor units. */
export function PnlText({ minor, currency, size = "base" }: { minor: bigint | null; currency: string; size?: "sm" | "base" | "lg" }) {
  if (minor === null) {
    return <span className={cn("text-muted-foreground", size === "lg" && "text-lg")}>—</span>;
  }
  const decimals = CURRENCY_DECIMALS[currency] ?? 2;
  const value = fromMinorUnits(minor, currency).toFixed(decimals);
  const positive = minor > 0n;
  const negative = minor < 0n;
  return (
    <span
      className={cn(
        "tabular-nums",
        size === "sm" && "text-sm",
        size === "lg" && "text-lg font-semibold",
        positive && "text-success",
        negative && "text-destructive",
        minor === 0n && "text-muted-foreground",
      )}
    >
      {positive ? "+" : ""}
      {currency} {value}
    </span>
  );
}

export function PnlBadge({ minor, currency }: { minor: bigint | null; currency: string }) {
  if (minor === null) return <span className="text-xs text-muted-foreground">—</span>;
  const label = minor > 0n ? "Win" : minor < 0n ? "Loss" : "Break-even";
  const tone =
    minor > 0n
      ? "bg-success/15 text-success ring-1 ring-success/30"
      : minor < 0n
        ? "bg-destructive/15 text-destructive ring-1 ring-destructive/30"
        : "bg-muted text-muted-foreground";
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", tone)}>
      {label}
    </span>
  );
}
