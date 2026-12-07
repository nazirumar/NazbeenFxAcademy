import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { FEATURE_STATUS_LABELS, type FeatureStatus } from "@/config/feature-status";

/**
 * Admin feature-readiness badge. Three honest states:
 *  - Live: shipped and usable with the current deployment configuration.
 *  - Needs configuration: shipped, but the integration's credentials are absent.
 *  - In development: not ready for use.
 */
export function FeatureStatusBadge({
  status,
  className,
}: {
  status: FeatureStatus;
  className?: string;
}) {
  const styles: Record<FeatureStatus, string> = {
    live: "bg-success/15 text-success ring-1 ring-success/30",
    "needs-configuration": "bg-warning/15 text-warning ring-1 ring-warning/30",
    "in-development": "text-muted-foreground",
  };

  return (
    <Badge
      variant={status === "live" ? "secondary" : "outline"}
      className={cn(styles[status], className)}
    >
      {FEATURE_STATUS_LABELS[status]}
    </Badge>
  );
}
