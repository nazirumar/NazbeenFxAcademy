"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

interface AttemptSummary {
  id: string;
  scorePercent: number | null;
  passed: boolean | null;
  status: string;
  startedAt: string;
  submittedAt: string | null;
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
  passingScore = 70,
}: {
  quizId: string;
  quizTitle: string;
  instructions: string | null;
  attemptLimit: number | null;
  passingScore?: number;
}) {
  const router = useRouter();
  const [questions, setQuestions] = useState<QuestionView[] | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({});
  const [numericAnswers, setNumericAnswers] = useState<Record<string, string>>({});
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SubmitView | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [history, setHistory] = useState<AttemptSummary[]>([]);
  const [expired, setExpired] = useState(false);
  const autoSubmittedRef = useRef(false);

  const loadHistory = useCallback(async () => {
    try {
      const response = await fetch(`/api/quizzes/${quizId}/attempts`, { cache: "no-store" });
      const body = (await response.json()) as { ok: boolean; data?: AttemptSummary[] };
      if (body.ok && Array.isArray(body.data)) setHistory(body.data);
    } catch {
      // History is supplementary; never block the assessment on it.
    }
  }, [quizId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/quizzes/${quizId}/attempts`, { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { ok: boolean; data?: AttemptSummary[] }) => {
        if (active && body.ok && Array.isArray(body.data)) setHistory(body.data);
      })
      .catch(() => {
        // History is supplementary; never block the assessment on it.
      });
    return () => {
      active = false;
    };
  }, [quizId]);

  const start = useCallback(async () => {
    setStartError(null);
    setExpired(false);
    setStarting(true);
    try {
      const response = await fetch(`/api/quizzes/${quizId}/attempts`, { method: "POST" });
      const body = (await response.json().catch(() => null)) as {
        ok: boolean;
        error?: { message: string };
        data?: { attemptId: string; expiresAt: string | null; questions: QuestionView[] };
      } | null;
      if (body?.ok && body.data) {
        autoSubmittedRef.current = false;
        setAttemptId(body.data.attemptId);
        setQuestions(body.data.questions);
        setExpiresAt(body.data.expiresAt);
        setSelections({});
        setTextAnswers({});
        setNumericAnswers({});
        setResult(null);
      } else {
        setStartError(body?.error?.message ?? "Could not start the assessment. Check your connection.");
      }
    } catch {
      setStartError("Could not start the assessment. Check your connection.");
    } finally {
      setStarting(false);
    }
  }, [quizId]);

  const submit = useCallback(async (): Promise<void> => {
    if (!attemptId || submitting || result) return;
    for (const question of questions ?? []) {
      if (question.type === "NUMERICAL") {
        const raw = (numericAnswers[question.id] ?? "").trim();
        if (raw && !Number.isFinite(Number(raw))) {
          setStartError(`Enter a valid number for question ${(questions ?? []).indexOf(question) + 1}.`);
          return;
        }
      }
    }
    setSubmitting(true);
    setStartError(null);
    try {
      const answers = (questions ?? []).map((q) => {
        const numericRaw = (numericAnswers[q.id] ?? "").trim();
        return {
          questionId: q.id,
          selectedOptionIds: selections[q.id] ?? [],
          textAnswer: textAnswers[q.id] ?? undefined,
          numericAnswer: q.type === "NUMERICAL" && numericRaw ? Number(numericRaw) : undefined,
        };
      });
      const response = await fetch(`/api/quiz-attempts/${attemptId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const body = (await response.json().catch(() => null)) as {
        ok: boolean;
        error?: { message: string };
        data?: SubmitView;
      } | null;
      if (body?.ok && body.data) {
        setResult(body.data);
        setRemainingSeconds(null);
        toast.success("Assessment submitted");
        router.refresh();
        void loadHistory();
      } else {
        const message = body?.error?.message ?? "Submission failed — check your connection.";
        setStartError(message);
        toast.error(message);
        if (/expired/i.test(message)) {
          setExpired(true);
          setQuestions(null);
          setAttemptId(null);
          setExpiresAt(null);
          void loadHistory();
        }
      }
    } catch {
      const message = "Submission failed — check your connection.";
      setStartError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }, [attemptId, loadHistory, numericAnswers, questions, result, router, selections, submitting, textAnswers]);

  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);

  // Timer for time-limited attempts; submits automatically when time runs out.
  useEffect(() => {
    if (!expiresAt || result) return;
    const tick = () => {
      const remaining = Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSeconds(remaining);
      if (remaining === 0 && !autoSubmittedRef.current && submitRef.current) {
        autoSubmittedRef.current = true;
        void submitRef.current();
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt, result]);

  const timerLabel = useMemo(() => {
    if (remainingSeconds === null) return null;
    const m = Math.floor(remainingSeconds / 60);
    const s = remainingSeconds % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }, [remainingSeconds]);

  const unansweredCount = useMemo(() => {
    return (questions ?? []).filter((q) => {
      if (q.type === "SHORT_ANSWER") return !(textAnswers[q.id] ?? "").trim();
      if (q.type === "NUMERICAL") return !(numericAnswers[q.id] ?? "").trim();
      return (selections[q.id] ?? []).length === 0;
    }).length;
  }, [questions, numericAnswers, selections, textAnswers]);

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
        <p className="mt-1 text-xs text-muted-foreground">Passing score: {passingScore}% · graded on the server.</p>
      </div>

      <div className="space-y-5 p-5">
        {startError ? (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {startError}
          </p>
        ) : null}

        {expired && !questions && !result ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              The time limit for that attempt expired before it was submitted. Start a new attempt if you have attempts remaining.
            </p>
            <Button onClick={() => void start()} disabled={starting}>
              {starting ? "Starting…" : "Start a new attempt"}
            </Button>
          </div>
        ) : null}

        {!questions && !startError && !expired ? (
          <div className="space-y-3">
            <Button onClick={() => void start()} disabled={starting}>
              {starting ? "Starting…" : history.length > 0 ? "Take another attempt" : "Start assessment"}
            </Button>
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
                    disabled={Boolean(result) || submitting}
                  />
                ) : question.type === "NUMERICAL" ? (
                  <input
                    type="number"
                    step="any"
                    className="w-40 rounded-md border border-border bg-background px-3 py-2 text-sm"
                    aria-label={`Numeric answer for question ${index + 1}`}
                    value={numericAnswers[question.id] ?? ""}
                    onChange={(e) => setNumericAnswers((prev) => ({ ...prev, [question.id]: e.target.value }))}
                    disabled={Boolean(result) || submitting}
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
                          disabled={Boolean(result) || submitting}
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
          <div className="space-y-2">
            <Button onClick={() => void submit()} disabled={submitting}>
              {submitting ? "Submitting…" : "Submit assessment"}
            </Button>
            {unansweredCount > 0 ? (
              <p className="text-xs text-muted-foreground">
                {unansweredCount} unanswered question{unansweredCount === 1 ? "" : "s"} — unanswered questions score zero.
              </p>
            ) : null}
          </div>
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

        {history.length > 0 ? (
          <div className="border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your attempts</p>
            <ul className="mt-2 space-y-1.5">
              {history.slice(0, 5).map((attempt) => (
                <li key={attempt.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{new Date(attempt.submittedAt ?? attempt.startedAt).toLocaleString()}</span>
                  <span>
                    {attempt.status === "IN_PROGRESS" ? "in progress" : `${attempt.scorePercent ?? "—"}% · ${attempt.passed === true ? "passed" : attempt.passed === false ? "not passed" : "awaiting review"}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
