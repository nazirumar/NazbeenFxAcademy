import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { FeedbackForm } from "@/components/instructors/admin-controls";

export const metadata = { title: "Instructors — Nazbeen Academy" };

export default async function InstructorsBrowsePage() {
  const user = await requireAuthenticatedUser("/dashboard/instructors");
  const profiles = await db.instructorProfile.findMany({
    where: { status: "PUBLISHED", visibility: { in: ["PUBLIC", "LINK_ONLY"] } },
    include: { user: { select: { id: true, name: true, profile: { select: { displayName: true } } } } },
    orderBy: { verified: "desc" },
    take: 50,
  });
  const myCourses = await db.courseEnrollment.findMany({
    where: { userId: user.id, status: { in: ["ACTIVE", "COMPLETED"] }, course: { instructors: { some: {} } } },
    include: { course: { select: { title: true, id: true, instructors: { where: { status: "ACTIVE" }, include: { user: { select: { id: true, name: true, profile: { select: { displayName: true } } } } } } } } },
    take: 20,
  });
  const myInstructors = myCourses.flatMap((enrollment) => enrollment.course.instructors.map((assignment) => ({ instructor: assignment.user, courseId: enrollment.course.id, courseTitle: enrollment.course.title })));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Instructors & mentors"
        description="Published educator profiles. Verification badges are granted by the academy after review — they are never inferred from self-submitted data."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Instructors" }]}
      />
      <section aria-label="Your instructors" className="space-y-3">
        <h2 className="text-lg font-semibold">Your instructors</h2>
        {myInstructors.length === 0 ? (
          <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">Enroll in a course to meet its teaching team.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {myInstructors.slice(0, 6).map((row, index) => (
              <li key={`${row.instructor.id}-${row.courseId}-${index}`} className="rounded-xl border border-border bg-surface p-4 text-sm">
                <span className="font-medium">{row.instructor.profile?.displayName ?? row.instructor.name}</span>
                <span className="text-xs text-muted-foreground"> · {row.courseTitle}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Teaching team directory" className="space-y-3">
        <h2 className="text-lg font-semibold">Meet the team</h2>
        {profiles.length === 0 ? (
          <EmptyState title="No published profiles yet" description="When instructors publish their profiles, they appear here." />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {profiles.map((profile) => (
              <li key={profile.id} className="rounded-xl border border-border bg-surface p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{profile.user.profile?.displayName ?? profile.user.name}</span>
                  {profile.verified ? <Badge className="font-normal">Verified</Badge> : null}
                </div>
                {profile.headline ? <p className="mt-1 text-sm text-muted-foreground">{profile.headline}</p> : null}
                <p className="mt-1 text-xs text-muted-foreground">{profile.expertise.slice(0, 3).join(" · ")}</p>
                <Link href={`/dashboard/instructors/${profile.slug}`} className="mt-2 inline-block text-sm text-primary underline-offset-4 hover:underline">View profile →</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Leave feedback" className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Leave feedback about your instructor</h2>
        <p className="mb-3 text-xs text-muted-foreground">One submission per course or program; feedback is moderated before publication and never shown with your identity.</p>
        {myInstructors.length === 0 ? (
          <p className="text-sm text-muted-foreground">Feedback becomes available after you enroll in a course.</p>
        ) : (
          <FeedbackForm
            instructorId={myInstructors[0]!.instructor.id}
            experienceType="COURSE"
            courseId={myInstructors[0]!.courseId}
          />
        )}
      </section>
    </div>
  );
}
