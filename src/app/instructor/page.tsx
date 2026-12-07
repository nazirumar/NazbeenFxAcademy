import Link from "next/link";
import { BookOpen, Users, ClipboardList, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/dashboard/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { getInstructorCourses } from "@/modules/courses/queries";
import { getGradingQueue } from "@/modules/courses/queries";
import { getInstructorDashboard } from "@/modules/instructors/workspace";

export const metadata = { title: "Instructor — Nazbeen Academy" };

export default async function InstructorOverviewPage() {
  const user = await requireAuthenticatedUser("/instructor");
  const canCreate = hasPermission(user, "courses:manage");
  const courses = await getInstructorCourses(user.id);
  const grading = await getGradingQueue(courses.map((c) => c.id));
  const totalStudents = courses.reduce((sum, c) => sum + c._count.enrollments, 0);
  const phase13 = await getInstructorDashboard(user).catch(() => null);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user.name?.trim().split(/\s+/)[0] ?? "instructor"}`}
        description="Your assigned courses, their students and the assessments awaiting review. Every number is computed from real records."
        crumbs={[{ label: "Instructor" }]}
        actions={
          canCreate ? (
            <Button size="sm" asChild>
              <Link href="/instructor/courses/new"><Plus className="size-3.5" aria-hidden="true" /> New course</Link>
            </Button>
          ) : undefined
        }
      />

      {phase13 && (phase13.upcomingAppointments.length > 0 || phase13.mentorshipPrograms.length > 0 || phase13.pendingQuestions > 0) ? (
        <section aria-label="Mentorship, appointments and questions" className="grid gap-3 sm:grid-cols-3">
          <Card><CardContent className="p-4">
            <p className="text-sm font-semibold">Mentorship</p>
            {phase13.mentorshipPrograms.length === 0 ? <p className="text-xs text-muted-foreground">No program assignments.</p> : (
              <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                {phase13.mentorshipPrograms.map((program) => <li key={program.id}>{program.title} · {program.participants} participant(s)</li>)}
              </ul>
            )}
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-sm font-semibold">Upcoming appointments</p>
            {phase13.upcomingAppointments.length === 0 ? <p className="text-xs text-muted-foreground">Nothing booked.</p> : (
              <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
                {phase13.upcomingAppointments.map((appointment) => <li key={appointment.id}>{appointment.topic} · {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(appointment.startsAt)} UTC · {appointment.studentName}</li>)}
              </ul>
            )}
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-sm font-semibold">Questions</p>
            <p className="text-xs text-muted-foreground">{phase13.pendingQuestions} thread(s) without your reply.</p>
            <a href="/instructor/questions" className="mt-1 inline-block text-xs text-primary underline">Answer questions →</a>
          </CardContent></Card>
        </section>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard icon={BookOpen} label="Assigned courses" value={courses.length} />
        <StatCard icon={Users} label="Enrolled students" value={phase13?.activeStudents ?? totalStudents} hint="active in your courses" />
        <StatCard icon={ClipboardList} label="Awaiting grading" value={grading.length} hint="written answers" />
      </div>

      <Card>
        <CardContent className="p-5">
          <h2 className="text-sm font-semibold text-foreground">Assigned courses</h2>
          {courses.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No courses assigned yet — an admin assigns courses under Admin → Instructors. You can
              {canCreate ? " also create a course and you will be assigned automatically." : " request assignments from an admin."}
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {courses.map((course) => (
                <li key={course.id}>
                  <Link
                    href={`/instructor/courses/${course.id}/edit`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 outline-none hover:border-primary/50 focus-visible:border-primary"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {course.title} {course.isSample ? <span className="ml-1 text-[10px] text-warning">demo</span> : null}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {course._count.lessons} lessons · {course._count.enrollments} students · {course._count.quizzes} assessments
                      </p>
                    </div>
                    <Badge variant="secondary">{course.status}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {grading.length > 0 ? (
        <Card>
          <CardContent className="p-5">
            <h2 className="text-sm font-semibold text-foreground">Assessments awaiting review</h2>
            <ul className="mt-3 space-y-2">
              {grading.slice(0, 5).map((entry) => (
                <li key={entry.id} className="rounded-lg border border-border p-3 text-sm">
                  <p className="font-medium text-foreground">{entry.question.prompt}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {entry.attempt.user.name ?? entry.attempt.user.email} · {entry.question.quiz.title} ·{" "}
                    <Link href="/instructor/assessments" className="text-primary underline-offset-4 hover:underline">grade now</Link>
                  </p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
