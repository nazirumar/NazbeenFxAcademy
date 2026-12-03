import { PageHeader } from "@/components/shared/page-header";
import { SessionEditor } from "@/components/live/session-editor";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";

/** Create session — starts as a DRAFT, invisible to students until published. */
export default async function NewSessionPage() {
  await requireAuthenticatedUser("/instructor/live/new");
  const [categories, providers, instructors, courses] = await Promise.all([
    db.liveSessionCategory.findMany({ where: { }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.liveSessionProvider.findMany({ where: { enabled: true }, orderBy: { name: "asc" }, select: { id: true, name: true, kind: true } }),
    db.user.findMany({ where: { role: { in: ["INSTRUCTOR", "MODERATOR", "ADMIN", "SUPER_ADMIN", "MENTOR"] } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" }, take: 100 }),
    db.course.findMany({ where: { status: { in: ["PUBLISHED", "DRAFT"] } }, select: { id: true, title: true }, orderBy: { title: "asc" }, take: 100 }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create live session"
        description="Fill the schedule and meeting details. The session stays a draft until you publish it — registration only opens for published sessions."
        crumbs={[{ label: "Instructor", href: "/instructor/live" }, { label: "New session" }]}
      />
      <SessionEditor
        values={{
          title: "", summary: "", description: "", type: "LIVE_CLASS", categoryId: "",
          startsAt: "", endsAt: "", timezone: "UTC", capacity: "", waitlistEnabled: false,
          registrationDeadline: "", visibility: "MEMBERS", joinWindowMinutes: "15",
          featured: false, providerId: "", meetingUrl: "", meetingInstructions: "",
          courseId: "", instructorIds: [],
        }}
        categories={categories}
        providers={providers}
        instructors={instructors.map((instructor) => ({ id: instructor.id, label: instructor.name ?? instructor.email }))}
        courses={courses}
      />
    </div>
  );
}
