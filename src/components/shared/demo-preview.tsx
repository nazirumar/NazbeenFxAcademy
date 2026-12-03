import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Labeled demo/sample preview shell. Any UI composition that illustrates
 * future functionality MUST be wrapped in this component so sample content
 * is never mistaken for real data.
 */
export function DemoPreview({
  label,
  caption,
  children,
  className,
}: {
  label: string;
  caption?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <figure
      className={cn(
        "rounded-2xl border border-border bg-card shadow-xl shadow-black/10",
        className,
      )}
    >
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <span className="text-xs font-medium text-foreground">{label}</span>
        <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
          Sample preview
        </span>
      </figcaption>
      <div className="p-4">{children}</div>
      {caption ? (
        <p className="border-t border-border px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
          {caption}
        </p>
      ) : null}
    </figure>
  );
}
