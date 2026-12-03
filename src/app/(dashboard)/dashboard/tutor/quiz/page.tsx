import Link from "next/link";
import { notFound } from "next/navigation";
import { ListChecks, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";
import { TutorGate } from "@/components/tutor/tutor-gate";
import { QuizRunner, type QuizQuestionView } from "@/components/tutor/quiz-runner";
import { GenerateQuizForm } from "@/components/tutor/generate-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { listPracticeQuizzes, getOwnedPracticeQuiz, listTopics, listPracticeAttempts } from "@/modules/tutor/data";
import { db } from "@/lib/db";

/**
 * Practice quizzes — AI-generated from topics or lessons (Pro), graded
 * deterministically for objective types, retryable, progress-tracked.
 */
export default async function TutorQuizPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireAuthenticatedUser("/dashboard/tutor/quiz");
  if (!(await canAccessAiJournal(user))) {
    return <TutorGate crumb="Quiz" />;
  }
  const params = await searchParams;
  const provider = getProviderStatus();
  const topics = await listTopics();
  const quizzes = await listPracticeQuizzes(user.id);
  const activeQuizId = params.q ?? null;
  const activeQuiz = activeQuizId ? await getOwnedPracticeQuiz(user.id, activeQuizId) : null;
  const latestAttemptRecord = activeQuizId
    ? (await listPracticeAttempts(user.id, activeQuizId))[0] ?? null
    : null;
  const lessonTitles = activeQuiz?.lessonId
    ? await db.lesson.findUnique({ where: { id: activeQuiz.lessonId }, select: { title: true, slug: true } })
    : null;

  const questionViews: QuizQuestionView[] = (activeQuiz?.questions ?? []).map((question) => ({
    id: question.id,
    ordinal: question.ordinal,
    type: question.type,
    prompt: question.prompt,
    options: (question.options as { label: string; text: string }[] | null) ?? null,
    points: question.points,
  }));
  const latestAttempt = latestAttemptRecord ? { scorePercent: latestAttemptRecord.scorePercent } : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Practice quizzes"
        description="AI-generated from topics or your authorized lessons. Objective questions are graded deterministically by the platform; concept answers get clearly-labelled AI-assisted grading. Practice scores never gate certificates."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor", href: "/dashboard/tutor" }, { label: "Quiz" }]}
      />
      <TutorNav />

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><Sparkles className="size-4 text-primary" aria-hidden="true" /> Generate a quiz</h2>
          <GenerateQuizForm topics={topics.map((topic) => ({ slug: topic.slug, title: topic.title }))} providerConfigured={provider.configured} />
        </CardContent>
      </Card>

      {activeQuiz ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-foreground">{activeQuiz.title}</h2>
              <p className="text-xs text-muted-foreground">
                {activeQuiz.difficulty.toLowerCase()} · {activeQuiz.questions.length} question(s)
                {lessonTitles ? <> · lesson: <Link href={`/learn/${lessonTitles.slug}`} className="text-primary underline-offset-4 hover:underline">{lessonTitles.title}</Link></> : null}
                {latestAttempt ? <> · last attempt {latestAttempt.scorePercent}%</> : null}
              </p>
            </div>
            <Badge variant="secondary">retryable</Badge>
          </div>
          <QuizRunner quizId={activeQuiz.id} questions={questionViews} />
        </div>
      ) : (
        <Card>
          <CardContent className="p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><ListChecks className="size-4" aria-hidden="true" /> Your practice quizzes</h2>
            {quizzes.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No practice quizzes yet — generate one above.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {quizzes.map((quiz) => (
                  <li key={quiz.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5">
                    <Link href={`/dashboard/tutor/quiz?q=${quiz.id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-primary underline-offset-4 hover:underline">
                      {quiz.title}
                    </Link>
                    <span className="text-xs text-muted-foreground">{quiz.questions.length} Q · {quiz.attempts[0] ? `${quiz.attempts[0].scorePercent}%` : "not attempted"}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
