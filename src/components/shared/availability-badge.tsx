import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Availability } from "@/config/marketing-content";

/**
 * Honest feature-availability badge: distinguishes shipped features from
 * planned ones. Never presents in-development work as live.
 */
export function AvailabilityBadge({
  status,
  className,
}: {
  status: Availability;
  className?: string;
}) {
  if (status === "live") {
    return (
      <Badge
        variant="secondary"
        className={cn("bg-success/15 text-success ring-1 ring-success/30", className)}
      >
        Live
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className={cn("text-muted-foreground", className)}>
      In development
    </Badge>
  );
}
