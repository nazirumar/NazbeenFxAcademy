"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface QuestionView {
  id: string;
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "NUMERICAL";
  prompt: string;
  points: number;
  options: { id: string; text: string }[];
}

interface SubmitView {
  scorePercent: number | null;
  passed: boolean | null;
  awaitingManualGrading: number;
  results: {
    questionId: string;
    isCorrect: boolean | null;
    pointsAwarded: number;
    correctOptionIds?: string[];
    explanation?: string | null;
  }[];
}

/**
 * Quiz player. The API returns questions WITHOUT the answer key; grading
 * happens server-side on submit, and correct answers are shown only when the
 * quiz's visibility rules allow it.
 */
export function QuizPlayer({
  quizId,
  quizTitle,
  instructions,
  attemptLimit,
}: {
  quizId: string;
  quizTitle: string;
  instructions: string | null;
  attemptLimit: number | null;
}) {
  const router = useRouter();
  const [questions, setQuestions] = useState<QuestionView[] | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({});
  const [numericAnswers, setNumericAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SubmitView | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  const start = useCallback(async () => {
    setStartError(null);
    const response = await fetch(`/api/quizzes/${quizId}/attempts`, { method: "POST" });
    const body = (await response.json()) as {
      ok: boolean;
      error?: { message: string };
      data?: { attemptId: string; expiresAt: string | null; questions: QuestionView[] };
    };
    if (body.ok && body.data) {
      setAttemptId(body.data.attemptId);
      setQuestions(body.data.questions);
      setExpiresAt(body.data.expiresAt);
    } else {
      setStartError(body.error?.message ?? "Could not start the assessment.");
    }
  }, [quizId]);

  // Timer for time-limited attempts.
  useEffect(() => {
    if (!expiresAt) return;
    const tick = () => {
      const remaining = Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSeconds(remaining);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  const timerLabel = useMemo(() => {
    if (remainingSeconds === null) return null;
    const m = Math.floor(remainingSeconds / 60);
    const s = remainingSeconds % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }, [remainingSeconds]);

  async function submit(): Promise<void> {
    if (!attemptId) return;
    setSubmitting(true);
    try {
      const answers = questions?.map((q) => ({
        questionId: q.id,
        selectedOptionIds: selections[q.id] ?? [],
        textAnswer: textAnswers[q.id] ?? undefined,
        numericAnswer: numericAnswers[q.id] ? Number(numericAnswers[q.id]) : undefined,
      }));
      const response = await fetch(`/api/quiz-attempts/${attemptId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const body = (await response.json()) as { ok: boolean; error?: { message: string }; data?: SubmitView };
      if (body.ok && body.data) {
        setResult(body.data);
        toast.success("Assessment submitted");
        router.refresh();
      } else {
        toast.error(body.error?.message ?? "Submission failed");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function toggleOption(questionId: string, optionId: string, multi: boolean): void {
    setSelections((prev) => {
      const current = prev[questionId] ?? [];
      if (!multi) return { ...prev, [questionId]: [optionId] };
      return {
        ...prev,
        [questionId]: current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId],
      };
    });
  }

  const resultFor = (questionId: string) => result?.results.find((r) => r.questionId === questionId);

  return (
    <section className="rounded-xl border border-border bg-card" aria-label={`Assessment: ${quizTitle}`}>
      <div className="border-b border-border px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">{quizTitle}</h2>
          {timerLabel ? (
            <span className={`font-mono text-sm ${remainingSeconds !== null && remainingSeconds < 60 ? "text-destructive" : "text-muted-foreground"}`}>
              ⏱ {timerLabel}
            </span>
          ) : null}
        </div>
        {instructions ? <p className="mt-1 text-xs text-muted-foreground">{instructions}</p> : null}
      </div>

      <div className="space-y-5 p-5">
        {startError ? (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {startError}
          </p>
        ) : null}

        {!questions && !startError ? (
          <div className="space-y-3">
            <Button onClick={() => void start()}>Start assessment</Button>
            {attemptLimit ? <p className="text-xs text-muted-foreground">Attempt limit: {attemptLimit}</p> : null}
          </div>
        ) : null}

        {questions?.map((question, index) => {
          const selected = selections[question.id] ?? [];
          const feedback = resultFor(question.id);
          return (
            <fieldset key={question.id} className="rounded-lg border border-border p-4" data-invalid={feedback && feedback.isCorrect === false ? "" : undefined}>
              <legend className="px-1 text-sm font-medium text-foreground">
                {index + 1}. {question.prompt} <span className="ml-1 text-xs text-muted-foreground">({question.points} pt{question.points === 1 ? "" : "s"})</span>
              </legend>
              <div className="mt-3 space-y-2">
                {question.type === "SHORT_ANSWER" ? (
                  <textarea
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                    rows={3}
                    aria-label={`Your answer for question ${index + 1}`}
                    value={textAnswers[question.id] ?? ""}
                    onChange={(e) => setTextAnswers((prev) => ({ ...prev, [question.id]: e.target.value }))}
                    disabled={Boolean(result)}
                  />
                ) : question.type === "NUMERICAL" ? (
                  <input
                    type="number"
                    step="any"
                    className="w-40 rounded-md border border-border bg-background px-3 py-2 text-sm"
                    aria-label={`Numeric answer for question ${index + 1}`}
                    value={numericAnswers[question.id] ?? ""}
                    onChange={(e) => setNumericAnswers((prev) => ({ ...prev, [question.id]: e.target.value }))}
                    disabled={Boolean(result)}
                  />
                ) : (
                  question.options.map((option) => {
                    const optionSelected = selected.includes(option.id);
                    const revealedCorrect = feedback?.correctOptionIds?.includes(option.id) ?? false;
                    return (
                      <label key={option.id} className="flex items-center gap-2.5 rounded-md border border-border px-3 py-2 text-sm outline-none has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-primary">
                        <input
                          type={question.type === "MULTIPLE_CHOICE" ? "checkbox" : "radio"}
                          name={`question-${question.id}`}
                          className="size-4 accent-primary"
                          checked={optionSelected}
                          onChange={() => toggleOption(question.id, option.id, question.type === "MULTIPLE_CHOICE")}
                          disabled={Boolean(result)}
                        />
                        <span className={revealedCorrect ? "font-medium text-success" : "text-foreground"}>{option.text}</span>
                        {revealedCorrect ? <span className="ml-auto text-xs text-success">correct</span> : null}
                      </label>
                    );
                  })
                )}
              </div>
              {feedback && feedback.explanation ? (
                <p className="mt-3 rounded-md bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">Why:</span> {feedback.explanation}
                </p>
              ) : null}
              {feedback && feedback.isCorrect !== null ? (
                <p className={`mt-2 text-xs ${feedback.isCorrect ? "text-success" : "text-destructive"}`}>
                  {feedback.isCorrect ? "Correct" : "Not quite"} · {feedback.pointsAwarded}/{question.points} pts
                </p>
              ) : null}
              {feedback && feedback.isCorrect === null ? (
                <p className="mt-2 text-xs text-muted-foreground">Awaiting instructor review.</p>
              ) : null}
            </fieldset>
          );
        })}

        {questions && !result ? (
          <Button onClick={() => void submit()} disabled={submitting}>
            {submitting ? "Submitting…" : "Submit assessment"}
          </Button>
        ) : null}

        {result ? (
          <div className="rounded-lg border border-primary/40 bg-primary/10 px-4 py-3">
            <p className="text-sm font-semibold text-foreground">
              Score: {result.scorePercent ?? "—"}%
              {result.passed === true ? " — passed" : result.passed === false ? " — not passed this time" : ""}
            </p>
            {result.awaitingManualGrading > 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {result.awaitingManualGrading} written answer{result.awaitingManualGrading === 1 ? "" : "s"} await
                instructor review — your final result updates after grading.
              </p>
            ) : null}
            <p className="mt-1 text-xs text-muted-foreground">
              Quizzes check understanding. They never certify trading competence or profitability.
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
