import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { SessionEditor, SessionLifecycleControls } from "@/components/live/session-editor";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { canManageSession } from "@/modules/live/access";
import { deriveSessionState } from "@/modules/live/lifecycle";

interface EditSessionPageProps {
  params: Promise<{ id: string }>;
}

/** Edit + lifecycle workspace for one session (ownership enforced). */
export default async function EditSessionPage({ params }: EditSessionPageProps) {
  const user = await requireAuthenticatedUser("/instructor/live");
  const { id } = await params;
  const session = await db.liveSession.findUnique({
    where: { id },
    include: { instructors: { select: { userId: true } } },
  });
  if (!session) notFound();
  if (!(await canManageSession(user, session))) notFound();

  const [categories, providers, instructors, courses, counts] = await Promise.all([
    db.liveSessionCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.liveSessionProvider.findMany({ where: { enabled: true }, orderBy: { name: "asc" }, select: { id: true, name: true, kind: true } }),
    db.user.findMany({ where: { role: { in: ["INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN", "MENTOR"] } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" }, take: 100 }),
    db.course.findMany({ where: { status: { in: ["PUBLISHED", "DRAFT"] } }, select: { id: true, title: true }, orderBy: { title: "asc" }, take: 100 }),
    Promise.all([
      db.liveSessionRegistration.count({ where: { sessionId: id, status: { in: ["REGISTERED", "ATTENDED"] } } }),
      db.liveSessionRegistration.count({ where: { sessionId: id, status: "WAITLISTED" } }),
      db.liveSessionAttendance.count({ where: { sessionId: id, status: { in: ["ATTENDED", "PARTIAL"] } } }),
    ]),
  ]);
  const state = deriveSessionState(session, new Date());

  return (
    <div className="space-y-6">
      <PageHeader
        title={session.title}
        description="Manage schedule, meeting, lifecycle and materials. Ownership enforced server-side."
        crumbs={[{ label: "Instructor", href: "/instructor/live" }, { label: session.title }]}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Registered", value: counts[0] },
          { label: "Waitlisted", value: counts[1] },
          { label: "Attended", value: counts[2] },
          { label: "Status", value: state.effective },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4">
              <p className="text-xl font-semibold tabular-nums">{stat.value}</p>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <SessionLifecycleControls sessionId={session.id} status={session.status} startsAt={session.startsAt} endsAt={session.endsAt} />

      <SessionEditor
        values={{
          id: session.id,
          title: session.title,
          summary: session.summary,
          description: session.descriptionMd,
          type: session.type,
          categoryId: session.categoryId ?? "",
          startsAt: session.startsAt.toISOString(),
          endsAt: session.endsAt.toISOString(),
          timezone: session.timezone,
          capacity: session.capacity !== null ? String(session.capacity) : "",
          waitlistEnabled: session.waitlistEnabled,
          registrationDeadline: session.registrationDeadline?.toISOString() ?? "",
          visibility: session.visibility,
          joinWindowMinutes: String(session.joinWindowMinutes),
          featured: session.featured,
          providerId: session.providerId ?? "",
          meetingUrl: session.meetingUrl ?? "",
          meetingInstructions: session.meetingInstructions ?? "",
          courseId: session.courseId ?? "",
          instructorIds: session.instructors.map((row) => row.userId),
        }}
        categories={categories}
        providers={providers}
        instructors={instructors.map((instructor) => ({ id: instructor.id, label: instructor.name ?? instructor.email }))}
        courses={courses}
      />

      <div className="flex flex-wrap gap-3 text-sm">
        <Link href={`/instructor/live/${session.id}/attendees`} className="text-primary underline-offset-4 hover:underline">Attendees →</Link>
        <Link href={`/instructor/live/${session.id}/attendance`} className="text-primary underline-offset-4 hover:underline">Attendance →</Link>
        <Link href={`/instructor/live/${session.id}/resources`} className="text-primary underline-offset-4 hover:underline">Resources &amp; replay →</Link>
        <Link href={`/dashboard/live/${session.slug}`} className="text-primary underline-offset-4 hover:underline">Student view →</Link>
      </div>
    </div>
  );
}
