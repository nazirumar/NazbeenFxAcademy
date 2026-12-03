import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Clock, Download, FileText, Globe, MessageSquare, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import {
  CheckinForm, FeedbackForm, JoinButton, RegistrationButtons,
} from "@/components/live/session-student-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getSessionBySlug } from "@/modules/live/sessions";
import { canAccessSessionContent, type AccessSession } from "@/modules/live/access";
import { deriveSessionState } from "@/modules/live/lifecycle";
import { formatInZone, buildSessionIcs } from "@/modules/live/time";
import { getMyRegistration } from "@/modules/live/registration";
import { resolveReplayForViewer } from "@/modules/live/materials";
import { getSessionDiscussionLink } from "@/modules/live/community";
import { getMyFeedback } from "@/modules/live/feedback";
import { db } from "@/lib/db";

interface SessionDetailProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}

const TYPE_LABELS: Record<string, string> = {
  LIVE_CLASS: "Live class", WEBINAR: "Webinar", WORKSHOP: "Workshop", QA_SESSION: "Q&A session",
  MENTORSHIP: "Mentorship", STRATEGY_REVIEW: "Strategy review", COURSE_LIVE: "Course live session", COMMUNITY_SESSION: "Community session",
};

/** Session detail — access, registration state, join window and replay are
 * all resolved server-side; the meeting URL never appears in page source. */
export default async function LiveSessionDetailPage({ params, searchParams }: SessionDetailProps) {
  const user = await requireAuthenticatedUser("/dashboard/live");
  const { slug } = await params;
  const query = await searchParams;

  const result = await getSessionBySlug(user, slug);
  if (!result.ok) {
    if (result.code === "NOT_FOUND") notFound();
    return (
      <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
        <PageHeader title="Session unavailable" crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Live Learning", href: "/dashboard/live" }, { label: "Session" }]} />
        <p className="rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">{result.message}</p>
      </div>
    );
  }
  const { session } = result.data;
  const state = deriveSessionState(session, new Date());
  const [registration, replay, discussion, feedback, resources] = await Promise.all([
    getMyRegistration(user.id, session.id),
    resolveReplayForViewer(user, session.id).catch(() => null),
    getSessionDiscussionLink(user, session.id),
    getMyFeedback(user.id, session.id),
    db.liveSessionResource.findMany({
      where: { sessionId: session.id, OR: [{ visibleFrom: null }, { visibleFrom: { lte: new Date() } }] },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const contentAccess = (await canAccessSessionContent(user, session as AccessSession)).allowed;
  const canSeeMaterials = contentAccess && (state.finished || state.effective === "LIVE" || registration !== null);
  const embeddable = query.embed === "1" && session.provider?.kind === "EMBEDDED";

  const ics = buildSessionIcs({
    uid: session.id,
    title: session.title,
    description: session.summary,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    providerName: session.provider?.name ?? null,
    detailsUrl: `/dashboard/live/${session.slug}`,
    status: session.status === "CANCELLED" ? "CANCELLED" : "CONFIRMED",
  });
  const seatsLeft = session.capacity !== null ? Math.max(0, session.capacity - session.registrationCount) : null;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8">
      <PageHeader
        title={session.title}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Live Learning", href: "/dashboard/live" }, { label: "Session" }]}
      />

      <div className="rounded-xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" className="font-normal">{TYPE_LABELS[session.type] ?? session.type}</Badge>
          {session.category ? <span>{session.category.name}</span> : null}
          <span className={`font-medium ${state.effective === "LIVE" ? "text-primary" : state.effective === "CANCELLED" || state.effective === "POSTPONED" ? "text-destructive" : ""}`}>
            {state.effective === "LIVE" ? "Live now" : state.effective.replaceAll("_", " ")}
          </span>
          {session.course ? (
            <Link href={`/learn/${session.course.slug}`} className="inline-flex items-center gap-1 hover:text-foreground hover:underline">
              Course: {session.course.title}
            </Link>
          ) : null}
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{session.summary}</p>

        <dl className="mt-4 grid gap-x-8 gap-y-2 border-t border-border pt-4 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="inline-flex items-center gap-1.5 text-muted-foreground"><CalendarDays className="size-4" aria-hidden /> Starts</dt>
          <dd>{formatInZone(session.startsAt, session.timezone)} ({session.timezone})</dd>
          <dt className="inline-flex items-center gap-1.5 text-muted-foreground"><Clock className="size-4" aria-hidden /> Ends</dt>
          <dd>{formatInZone(session.endsAt, session.timezone)}</dd>
          <dt className="inline-flex items-center gap-1.5 text-muted-foreground"><Globe className="size-4" aria-hidden /> Same moment in UTC</dt>
          <dd>{formatInZone(session.startsAt, "UTC")} (UTC)</dd>
          <dt className="text-muted-foreground">Instructor{session.instructors.length === 1 ? "" : "s"}</dt>
          <dd>{session.instructors.map((row) => row.user.profile?.displayName ?? row.user.name ?? "Staff").join(", ") || "To be announced"}</dd>
          {session.capacity !== null ? (
            <>
              <dt className="text-muted-foreground">Seats</dt>
              <dd>{seatsLeft === 0 ? `Full (${session.capacity} seats)` : `${seatsLeft} of ${session.capacity} seats available`} — {session.registrationCount} registered</dd>
            </>
          ) : null}
        </dl>

        <div
          className="prose-sm mt-4 space-y-3 text-sm leading-relaxed [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-secondary [&_code]:px-1 [&_h3]:mt-3 [&_h3]:font-semibold [&_h4]:mt-3 [&_h4]:font-semibold [&_img]:max-w-full [&_li]:ml-4 [&_li]:list-disc [&_ol>li]:list-decimal [&_pre]:overflow-x-auto [&_pre]:rounded [&_pre]:bg-secondary [&_pre]:p-2"
          // Sanitized server-side at write time (Phase 10 renderer).
          dangerouslySetInnerHTML={{ __html: session.descriptionHtml }}
        />

        {session.status === "CANCELLED" || session.status === "POSTPONED" ? (
          <p className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {session.status === "CANCELLED" ? "This session was cancelled — registrations are closed." : "This session was postponed — a new date will be announced. Your registration is kept."}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
          {registration?.status === "REGISTERED" ? (
            <JoinButton sessionId={session.id} joinable={state.joinable} embeddable={Boolean(embeddable)} />
          ) : state.effective === "LIVE" ? (
            <p className="text-sm text-muted-foreground">The session is live — registration is required to join.</p>
          ) : null}
          <RegistrationButtons
            sessionId={session.id}
            status={registration?.status === "REGISTERED" ? "REGISTERED" : registration?.status === "WAITLISTED" ? "WAITLISTED" : null}
            registrationOpen={state.registrationOpen && session.status !== "CANCELLED" && session.status !== "POSTPONED"}
            canRegister
          />
          <a
            href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}
            download={`${session.slug}.ics`}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm hover:bg-secondary"
          >
            <Download className="size-4" aria-hidden /> Add to calendar (.ics)
          </a>
        </div>

        {registration?.status === "REGISTERED" && session.meetingInstructions && state.effective !== "COMPLETED" ? (
          <p className="mt-3 rounded-lg border border-border bg-secondary/40 p-3 text-sm text-muted-foreground">
            <FileText className="mr-1.5 inline size-4" aria-hidden /> Joining instructions: {session.meetingInstructions}
          </p>
        ) : null}

        {registration && ["REGISTERED", "WAITLISTED"].includes(registration.status) && (state.effective === "LIVE" || (state.finished && Number(new Date()) <= session.endsAt.getTime() + 15 * 60_000 && session.status !== "COMPLETED")) ? (
          <div className="mt-4 border-t border-border pt-4">
            <CheckinForm sessionId={session.id} />
            <p className="mt-1 text-xs text-muted-foreground">
              Type the 6-digit code the instructor shares during the session to record your attendance.
            </p>
          </div>
        ) : null}
      </div>

      {embeddable ? (
        <section aria-label="Embedded meeting" className="rounded-xl border border-primary/50 p-4">
          {/* Embedded mode only for providers whose kind is EMBEDDED with an
              allowlisted host — access re-validated server-side before this
              section renders, and the join route is the gatekeeper. */}
          <p className="mb-2 text-sm text-muted-foreground">Embedded meeting ({session.provider?.name}). If the frame stays empty, open the provider in a new tab from the join button.</p>
        </section>
      ) : null}

      {canSeeMaterials && resources.length > 0 ? (
        <section aria-label="Session resources" className="space-y-2">
          <h2 className="text-lg font-semibold">Session resources</h2>
          <ul className="space-y-2">
            {resources.map((resource) => (
              <li key={resource.id} className="flex items-center justify-between rounded-xl border border-border bg-surface p-3 text-sm">
                <span className="font-medium">{resource.title} <span className="ml-1 text-xs text-muted-foreground">({resource.kind.replaceAll("_", " ").toLowerCase()})</span></span>
                <a href={`/api/live/resources/${resource.id}/download`} className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                  <Download className="size-4" aria-hidden /> {resource.externalUrl ? "Open link" : "Download"}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {replay !== null && replay.ok ? (
        <section aria-label="Replay" className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-base font-semibold">Replay: {replay.data.title}</h2>
          {replay.data.description ? <p className="mt-1 text-sm text-muted-foreground">{replay.data.description}</p> : null}
          <a href={`/api/live/recordings/${replay.data.recordingId}/watch`} className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            <Video className="size-4" aria-hidden /> Watch replay
          </a>
        </section>
      ) : state.finished && session.recording ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
          {session.recording.status === "PROCESSING" ? "The replay is being processed and will appear here." : session.recording.status === "AVAILABLE" ? "A replay exists for this session — open it from the Replays page." : "No replay has been published for this session yet."}
        </p>
      ) : null}

      {discussion ? (
        <p className="text-sm text-muted-foreground">
          <MessageSquare className="mr-1.5 inline size-4" aria-hidden />
          {discussion.accessible ? (
            <>Session discussion: <Link href={discussion.url} className="text-primary underline-offset-4 hover:underline">{discussion.title}</Link></>
          ) : (
            <>A discussion thread is linked to this session (visible to members with access to its space).</>
          )}
        </p>
      ) : null}

      {state.finished && registration && registration.status !== "CANCELLED" ? (
        <section aria-label="Session feedback" className="space-y-2">
          <h2 className="text-lg font-semibold">Session feedback</h2>
          <FeedbackForm
            sessionId={session.id}
            existing={feedback ? { overall: feedback.overall, clarity: feedback.clarity, instructorRating: feedback.instructorRating, suggestion: feedback.suggestion } : null}
          />
        </section>
      ) : null}
    </div>
  );
}
