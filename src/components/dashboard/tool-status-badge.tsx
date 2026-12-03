import { Badge } from "@/components/ui/badge";
import type { ToolAvailability } from "@/config/tools-data";
import { cn } from "@/lib/utils";

/**
 * Exact tool-availability badge for the dashboard tools overview — mirrors
 * the public /tools page states (Available / Preview / Coming soon) so the
 * workspace never overstates what is usable today.
 */
const CONFIG: Record<ToolAvailability, { label: string; className: string }> = {
  available: { label: "Available", className: "bg-success/15 text-success ring-1 ring-success/30" },
  preview: { label: "Preview", className: "bg-primary/12 text-primary ring-1 ring-primary/30" },
  "coming-soon": { label: "Coming soon", className: "text-muted-foreground" },
};

export function ToolStatusBadge({ status }: { status: ToolAvailability }) {
  const config = CONFIG[status];
  return (
    <Badge variant="secondary" className={cn("tracking-wide uppercase", config.className)}>
      {config.label}
    </Badge>
  );
}
