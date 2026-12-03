import Link from "next/link";
import { CalendarDays, Clock, Users, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { deriveSessionState } from "@/modules/live/lifecycle";
import { formatInZone } from "@/modules/live/time";
import type { SessionCard as SessionCardData } from "@/modules/live/sessions";

const TYPE_LABELS: Record<string, string> = {
  LIVE_CLASS: "Live class",
  WEBINAR: "Webinar",
  WORKSHOP: "Workshop",
  QA_SESSION: "Q&A session",
  MENTORSHIP: "Mentorship",
  STRATEGY_REVIEW: "Strategy review",
  COURSE_LIVE: "Course live session",
  COMMUNITY_SESSION: "Community session",
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  PUBLISHED: "Open for registration",
  SCHEDULED: "Scheduled",
  LIVE: "Live now",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  POSTPONED: "Postponed",
};

export function LiveSessionCard({
  session,
  timezone,
}: {
  session: SessionCardData;
  timezone: string;
}) {
  const state = deriveSessionState(
    { status: session.status, startsAt: session.startsAt, endsAt: session.endsAt, joinWindowMinutes: session.joinWindowMinutes },
    new Date(),
  );
  const instructorNames = session.instructors.map((row) => row.user.profile?.displayName ?? row.user.name).filter(Boolean);
  const seatsLeft = session.capacity !== null ? Math.max(0, session.capacity - session.registrationCount) : null;

  return (
    <Card className="transition-colors hover:border-primary/40">
      <CardContent className="p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" className="font-normal">{TYPE_LABELS[session.type] ?? session.type}</Badge>
          {session.category ? <span>{session.category.name}</span> : null}
          <span
            className={`inline-flex items-center gap-1 font-medium ${
              state.effective === "LIVE" ? "text-primary" : state.effective === "CANCELLED" || state.effective === "POSTPONED" ? "text-destructive" : ""
            }`}
          >
            {state.effective === "LIVE" ? <Video className="size-3.5" aria-hidden /> : <CalendarDays className="size-3.5" aria-hidden />}
            {STATUS_LABELS[state.effective] ?? state.effective}
          </span>
          {session.featured ? <Badge className="font-normal">Featured</Badge> : null}
        </div>
        <h3 className="mt-2 text-base font-semibold leading-snug">
          <Link href={`/dashboard/live/${session.slug}`} className="hover:text-primary hover:underline">
            {session.title}
          </Link>
        </h3>
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{session.summary}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden /> {formatInZone(session.startsAt, session.timezone)}
          </span>
          <span>({session.timezone} · your time: {formatInZone(session.startsAt, timezone)})</span>
          {instructorNames.length > 0 ? <span>{instructorNames.join(", ")}</span> : null}
          {session.capacity !== null ? (
            <span className="inline-flex items-center gap-1">
              <Users className="size-3.5" aria-hidden /> {seatsLeft === 0 ? "Full" : `${seatsLeft} of ${session.capacity} seats left`}
            </span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

export { TYPE_LABELS, STATUS_LABELS };
