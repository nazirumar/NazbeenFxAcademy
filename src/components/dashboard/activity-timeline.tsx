import type { ComponentType } from "react";
import {
  BookOpen,
  CircleCheck,
  Compass,
  FileText,
  NotebookPen,
  PlayCircle,
  Target,
  Timer,
  Wallet,
} from "lucide-react";
import type { ActivityType } from "@/lib/activity-types";const ICONS: Record<ActivityType, ComponentType<{ className?: string }>> = {
  COURSE_ENROLLED: BookOpen,
  LESSON_STARTED: PlayCircle,
  LESSON_COMPLETED: CircleCheck,
  RESOURCE_VIEWED: FileText,
  STUDY_SESSION_STARTED: Timer,
  STUDY_SESSION_COMPLETED: Timer,
  GOAL_COMPLETED: Target,
  PROFILE_UPDATED: NotebookPen,
  PAYMENT_SUCCESS: Wallet,
  PAYMENT_FAILED: Wallet,
  SUBSCRIPTION_CANCELLED: Wallet,
};

const LABELS: Record<ActivityType, string> = {
  COURSE_ENROLLED: "Enrolled",
  LESSON_STARTED: "Lesson started",
  LESSON_COMPLETED: "Lesson completed",
  RESOURCE_VIEWED: "Resource viewed",
  STUDY_SESSION_STARTED: "Study started",
  STUDY_SESSION_COMPLETED: "Study session",
  GOAL_COMPLETED: "Goal",
  PROFILE_UPDATED: "Profile",
  PAYMENT_SUCCESS: "Payment",
  PAYMENT_FAILED: "Payment",
  SUBSCRIPTION_CANCELLED: "Subscription",
};

export interface ActivityItem {
  id: string;
  activityType: ActivityType;
  description: string | null;
  createdAt: Date;
}

/** Vertical timeline of real activity records. */
export function ActivityTimeline({ items }: { items: ActivityItem[] }) {
  if (items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No activity recorded yet. Study sessions, goal updates and profile changes appear here as
        they happen.
      </p>
    );
  }

  const formatter = new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <ol className="space-y-3">
      {items.map((item) => {
        const Icon = ICONS[item.activityType] ?? Compass;
        return (
          <li key={item.id} className="flex gap-3">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Icon className="size-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm text-foreground">{item.description ?? LABELS[item.activityType]}</p>
              <p className="text-xs text-muted-foreground">
                {LABELS[item.activityType]} · {formatter.format(item.createdAt)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
