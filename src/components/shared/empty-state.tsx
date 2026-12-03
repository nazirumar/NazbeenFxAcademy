import type { ComponentType, ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Reusable honest empty state. Used across dashboard/admin widgets and
 * not-yet-implemented feature pages.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  note,
  className,
}: {
  icon?: ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: ReactNode;
  note?: string;
  className?: string;
}) {
  return (
    <Card className={cn("border-dashed shadow-none", className)}>
      <CardContent className="flex flex-col items-center gap-3 px-6 py-10 text-center sm:py-12">
        {Icon ? (
          <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Icon className="size-5" aria-hidden="true" />
          </span>
        ) : null}
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {description ? (
            <p className="mx-auto max-w-md text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {action ? <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div> : null}
        {note ? <p className="mt-1 text-xs text-muted-foreground/80">{note}</p> : null}
      </CardContent>
    </Card>
  );
}
