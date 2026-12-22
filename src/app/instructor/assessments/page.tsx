import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { GradeAnswerForm } from "@/components/courses/grade-answer-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getInstructorCourses, getGradingQueue } from "@/modules/courses/queries";

export const metadata = { title: "Assessments — Nazbeen Academy" };

/**
 * Assessment management: the instructor's quizzes across assigned courses
 * plus the short-answer grading queue. Objective questions are already
 * graded server-side at submission time.
 */
export default async function InstructorAssessmentsPage() {
  await requireAuthenticatedUser("/instructor/assessments");
  const courses = await getInstructorCourses((await requireAuthenticatedUser("/instructor/assessments")).id);
  const grading = await getGradingQueue(courses.map((c) => c.id));

  const quizzes = await Promise.all(
    courses.map(async (course) => {
      const db = (await import("@/lib/db")).db;
      return {
        course,
        quizzes: await db.quiz.findMany({
          where: { courseId: course.id },
          orderBy: { updatedAt: "desc" },
          select: {
            id: true,
            title: true,
            published: true,
            passingScore: true,
            attemptLimit: true,
            _count: { select: { questions: true, attempts: true } },
          },
        }),
      };
    }),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assessments"
        description="Quizzes across your assigned courses and written answers awaiting grading. Grading a written answer re-computes the attempt score server-side."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Assessments" }]}
      />

      <div className="grid gap-4 md:grid-cols-2">
        {quizzes.map(({ course, quizzes: quizList }) => (
          <Card key={course.id}>
            <CardContent className="p-5">
              <h2 className="text-sm font-semibold text-foreground">{course.title}</h2>
              {quizList.length === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">No assessments yet — add them from the curriculum builder.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {quizList.map((quiz) => (
                    <li key={quiz.id} className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">{quiz.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {quiz._count.questions} questions · {quiz._count.attempts} attempts · pass ≥ {quiz.passingScore}%
                        </p>
                        <Link
                          href={`/instructor/courses/${course.id}/edit#builder-heading`}
                          className="mt-1 inline-block text-xs font-medium text-primary underline-offset-4 hover:underline"
                        >
                          Manage questions in curriculum
                        </Link>
                      </div>
                      <Badge variant={quiz.published ? "secondary" : "outline"} className={quiz.published ? "bg-success/15 text-success ring-1 ring-success/30" : ""}>
                        {quiz.published ? "published" : "draft"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="p-5">
          <h2 className="text-sm font-semibold text-foreground">Grading queue ({grading.length})</h2>
          {grading.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nothing awaiting review — written answers appear here when students submit.</p>
          ) : (
            <ul className="mt-3 space-y-4">
              {grading.map((entry) => (
                <li key={entry.id} className="rounded-xl border border-border p-4">
                  <p className="text-xs text-muted-foreground">
                    {entry.attempt.user.name ?? entry.attempt.user.email} · {entry.question.quiz.course.title} · {entry.question.quiz.title} · max {entry.question.points} pts
                  </p>
                  <p className="mt-2 text-sm font-medium text-foreground">{entry.question.prompt}</p>
                  <p className="mt-2 rounded-md bg-secondary/50 px-3 py-2 text-sm text-foreground">
                    {entry.textAnswer ?? "(no written answer submitted)"}
                  </p>
                  {entry.question.gradingNotes ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">Grading notes:</span> {entry.question.gradingNotes}
                    </p>
                  ) : null}
                  <div className="mt-3">
                    <GradeAnswerForm answerId={entry.id} maxPoints={entry.question.points} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
