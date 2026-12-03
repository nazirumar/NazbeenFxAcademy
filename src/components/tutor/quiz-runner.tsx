"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { SafeMarkdown } from "@/components/ai-journal/safe-markdown";
import { submitPracticeAttemptAction } from "@/modules/tutor/actions";

/**
 * Practice quiz runner (Phase 09). Objective questions are graded
 * deterministically server-side; CONCEPT questions are AI-assisted with the
 * disclaimer shown. Correct answers and explanations arrive only after
 * submission — never before.
 */

export interface QuizQuestionView {
  id: string;
  ordinal: number;
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "CONCEPT";
  prompt: string;
  options: { label: string; text: string }[] | null;
  points: number;
}

export interface AttemptFeedback {
  questionId: string;
  correct: boolean | null;
  pointsAwarded: number;
  aiNotes: string | null;
}

interface AttemptResult {
  attemptId: string;
  scorePercent: number;
  aiDisclaimer?: string;
}

export function QuizRunner({ quizId, questions }: { quizId: string; questions: QuizQuestionView[] }) {
  const [explanations, setExplanations] = useState<Record<string, string>>({});
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [feedback, setFeedback] = useState<AttemptFeedback[] | null>(null);

  const setAnswer = (questionId: string, value: unknown) => {
    setAnswers((previous) => ({ ...previous, [questionId]: value }));
  };

  const submit = () => {
    const unanswered = questions.filter((question) => answers[question.id] === undefined && question.type !== "CONCEPT");
    if (unanswered.length > 0) {
      toast.error(`${unanswered.length} question(s) still unanswered.`);
      return;
    }
    setSubmitting(true);
    void (async () => {
      const response = await submitPracticeAttemptAction(quizId, answers);
      setSubmitting(false);
      if (!response.ok) {
        toast.error(response.error.message);
        return;
      }
      setResult({ attemptId: response.data.attemptId, scorePercent: response.data.scorePercent, aiDisclaimer: response.data.aiDisclaimer });
      setExplanations(response.data.explanations);
      setFeedback(response.data.perQuestion);
      toast.success(`Recorded score: ${response.data.scorePercent}%`);
    })();
  };

  return (
    <div className="space-y-4">
      {questions.map((question) => (
        <Card key={question.id}>
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-medium text-foreground">
                {question.ordinal}. {question.prompt}
              </p>
              <Badge variant="secondary">{question.points} pt{question.points === 1 ? "" : "s"}</Badge>
            </div>
            <div className="mt-3 space-y-2">
              {question.type === "TRUE_FALSE" ? (
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="radio" name={`q-${question.id}`} onChange={() => setAnswer(question.id, true)} disabled={!!result} /> True
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="radio" name={`q-${question.id}`} onChange={() => setAnswer(question.id, false)} disabled={!!result} /> False
                  </label>
                </div>
              ) : null}
              {question.options?.map((option) => (
                <label key={option.label} className="flex items-start gap-2 text-sm">
                  <input
                    type={question.type === "MULTIPLE_CHOICE" ? "checkbox" : "radio"}
                    name={`q-${question.id}`}
                    className="mt-1"
                    disabled={!!result}
                    onChange={() => {
                      if (question.type === "MULTIPLE_CHOICE") {
                        const current = Array.isArray(answers[question.id]) ? (answers[question.id] as string[]) : [];
                        setAnswer(question.id, current.includes(option.label) ? current.filter((item) => item !== option.label) : [...current, option.label]);
                      } else {
                        setAnswer(question.id, option.label);
                      }
                    }}
                  />
                  <span>
                    <span className="font-medium">{option.label}.</span> {option.text}
                  </span>
                </label>
              ))}
              {question.type === "SHORT_ANSWER" || question.type === "CONCEPT" ? (
                <Field>
                  <FieldLabel htmlFor={`a-${question.id}`} className="sr-only">Your answer</FieldLabel>
                  <textarea
                    id={`a-${question.id}`}
                    rows={question.type === "CONCEPT" ? 4 : 2}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
                    placeholder={question.type === "CONCEPT" ? "Explain in your own words…" : "Short answer…"}
                    onChange={(event) => setAnswer(question.id, event.target.value)}
                    disabled={!!result}
                  />
                </Field>
              ) : null}
            </div>
            {result && feedback ? (
              <div className="mt-3 rounded-lg border border-border bg-secondary/40 p-3 text-sm">
                {(() => {
                  const item = feedback.find((entry) => entry.questionId === question.id);
                  if (!item) return null;
                  return (
                    <div className="space-y-1">
                      <p className="text-xs">
                        {item.correct === null ? (
                          <span className="text-warning">Ungraded (AI grader unavailable) — excluded from the score.</span>
                        ) : item.correct ? (
                          <span className="text-success">Correct · {item.pointsAwarded} pt(s)</span>
                        ) : (
                          <span className="text-destructive">Not correct · 0 pts</span>
                        )}
                      </p>
                      {item.aiNotes ? <p className="text-xs text-muted-foreground">AI grader notes: {item.aiNotes}</p> : null}
                      {explanations[question.id] ? <SafeMarkdown content={`**Explanation:** ${explanations[question.id]}`} /> : null}
                    </div>
                  );
                })()}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ))}

      {!result ? (
        <Button onClick={submit} disabled={submitting}>
          {submitting ? "Submitting…" : "Submit answers"}
        </Button>
      ) : (
        <div className="space-y-3">
          <Card>
            <CardContent className="p-5">
              <p className="text-sm font-semibold text-foreground">
                Submitted — recorded score: <span className="tabular-nums text-primary">{result.scorePercent}%</span>
              </p>
              {result.aiDisclaimer ? <p className="mt-2 text-xs text-muted-foreground">{result.aiDisclaimer}</p> : null}
              <p className="mt-2 text-xs text-muted-foreground">Objective questions were graded deterministically by the platform. Retrying builds review evidence — scores are practice only, never certificates.</p>
              <Button size="sm" variant="outline" className="mt-3" onClick={() => router.push("/dashboard/tutor/quiz")}>
                Back to practice quizzes
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
