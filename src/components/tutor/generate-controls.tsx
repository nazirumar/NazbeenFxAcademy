"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  createFlashcardAction,
  deleteFlashcardAction,
  generateFlashcardsAction,
  reviewFlashcardAction,
  setFlashcardUnderstoodAction,
} from "@/modules/tutor/actions";

/** Shared generation form for practice quizzes. */
export function GenerateQuizForm({ topics, providerConfigured }: { topics: { slug: string; title: string }[]; providerConfigured: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [topicSlug, setTopicSlug] = useState("");
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<"BEGINNER" | "INTERMEDIATE" | "ADVANCED">("BEGINNER");
  const [error, setError] = useState<string | null>(null);

  const generate = () => {
    if (!topicSlug) {
      setError("Choose a topic (or generate from a lesson in the course tutor).");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await generateQuizActionSafe({ topicSlug, difficulty, questionCount: count });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      if (result.data.providerUnavailable) {
        setError(result.data.providerUnavailable);
        return;
      }
      toast.success("Practice quiz generated.");
      router.push(`/dashboard/tutor/quiz?q=${result.data.id}`);
    });
  };

  return (
    <div className="mt-3 space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <Field>
          <FieldLabel htmlFor="quiz-topic">Topic</FieldLabel>
          <select
            id="quiz-topic"
            aria-label="Quiz topic"
            value={topicSlug}
            onChange={(event) => setTopicSlug(event.target.value)}
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
          >
            <option value="">Choose a topic…</option>
            {topics.map((topic) => <option key={topic.slug} value={topic.slug}>{topic.title}</option>)}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="quiz-count">Questions</FieldLabel>
          <select id="quiz-count" aria-label="Question count" value={count} onChange={(event) => setCount(Number(event.target.value))} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
            {[3, 5, 8, 10].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="quiz-difficulty">Difficulty</FieldLabel>
          <select id="quiz-difficulty" aria-label="Quiz difficulty" value={difficulty} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
            <option value="BEGINNER">Beginner</option>
            <option value="INTERMEDIATE">Intermediate</option>
            <option value="ADVANCED">Advanced</option>
          </select>
        </Field>
        <div className="flex items-end">
          <Button size="sm" onClick={generate} disabled={pending || !providerConfigured}>
            {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Plus className="size-3.5" aria-hidden="true" />} Generate
          </Button>
        </div>
      </div>
      {error ? <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">{error}</p> : null}
      {!providerConfigured ? <p className="text-xs text-warning">No AI provider configured — generation is unavailable; nothing is simulated.</p> : null}
    </div>
  );
}

async function generateQuizActionSafe(input: { topicSlug: string; difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED"; questionCount: number }) {
  const { generatePracticeQuizAction } = await import("@/modules/tutor/actions");
  return generatePracticeQuizAction(input);
}

/** Flashcard deck: generate (topic), manual add, review, understand, delete. */
export interface FlashcardView {
  id: string;
  question: string;
  answer: string;
  example: string | null;
  topicTitle: string | null;
  box: number;
  dueAt: string;
  status: "REVIEWING" | "UNDERSTOOD";
  reviewCount: number;
  correctCount: number;
}

export function FlashcardDeck({
  cards,
  topics,
  providerConfigured,
  preselectedTopic,
  dueCount,
}: {
  cards: FlashcardView[];
  topics: { slug: string; title: string }[];
  providerConfigured: boolean;
  preselectedTopic?: string;
  /** Computed server-side (render purity): cards whose dueAt has passed. */
  dueCount: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [topicSlug, setTopicSlug] = useState(preselectedTopic ?? "");
  const [manualQuestion, setManualQuestion] = useState("");
  const [manualAnswer, setManualAnswer] = useState("");
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const generate = () => {
    if (!topicSlug) {
      setError("Choose a topic to generate cards from.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await generateFlashcardsAction({ topicSlug, count: 6 });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      if (result.data.providerUnavailable) {
        setError(result.data.providerUnavailable);
        return;
      }
      toast.success(`${result.data.created} flashcard(s) generated.`);
      router.refresh();
    });
  };

  const review = (cardId: string, correct: boolean) => {
    startTransition(async () => {
      const result = await reviewFlashcardAction(cardId, correct);
      if (result.ok) {
        toast.success(`Box ${result.data.box} — next review ${result.data.dueAt.slice(0, 10)}.`);
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  const understand = (cardId: string, understood: boolean) => {
    startTransition(async () => {
      const result = await setFlashcardUnderstoodAction(cardId, understood);
      if (result.ok) {
        toast.success(understood ? "Marked as understood (your own call — cards stay reviewable)." : "Back in review rotation.");
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  const remove = (cardId: string) => {
    startTransition(async () => {
      const result = await deleteFlashcardAction(cardId);
      if (result.ok) {
        toast.success("Flashcard deleted.");
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  const addManual = () => {
    if (manualQuestion.trim().length < 5 || manualAnswer.trim().length < 2) {
      setError("Give the card a question (5+ chars) and an answer.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await createFlashcardAction({ question: manualQuestion, answer: manualAnswer, topicSlug: topicSlug || undefined });
      if (result.ok) {
        toast.success("Flashcard saved.");
        setManualQuestion("");
        setManualAnswer("");
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field>
            <FieldLabel htmlFor="card-topic">Generate from topic (Pro)</FieldLabel>
            <select id="card-topic" aria-label="Flashcard topic" value={topicSlug} onChange={(event) => setTopicSlug(event.target.value)} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
              <option value="">Choose a topic…</option>
              {topics.map((topic) => <option key={topic.slug} value={topic.slug}>{topic.title}</option>)}
            </select>
          </Field>
          <div className="flex items-end gap-2">
            <Button size="sm" onClick={generate} disabled={pending || !providerConfigured}>
              {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Plus className="size-3.5" aria-hidden="true" />} Generate cards
            </Button>
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field>
            <FieldLabel htmlFor="card-q">Add a card manually (free)</FieldLabel>
            <Input id="card-q" aria-label="Card question" value={manualQuestion} onChange={(event) => setManualQuestion(event.target.value)} placeholder="What is a pip?" />
          </Field>
          <Field>
            <FieldLabel htmlFor="card-a">Answer</FieldLabel>
            <Input id="card-a" aria-label="Card answer" value={manualAnswer} onChange={(event) => setManualAnswer(event.target.value)} placeholder="The standard unit of price movement…" />
          </Field>
          <div className="flex items-end">
            <Button size="sm" variant="outline" onClick={addManual} disabled={pending}>Add card</Button>
          </div>
        </div>
        {error ? <p role="alert" className="mt-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">{error}</p> : null}
        {!providerConfigured ? <p className="mt-2 text-xs text-warning">No AI provider configured — AI generation is unavailable; manual cards and review still work.</p> : null}
      </div>

      {dueCount > 0 ? (
        <p className="rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm text-primary">{dueCount} card(s) due for review.</p>
      ) : null}

      {cards.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">No flashcards yet — generate from a topic or add one manually.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {cards.map((card) => (
            <div key={card.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-medium text-foreground">{card.question}</p>
                <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
                  box {card.box} · {card.status === "UNDERSTOOD" ? "understood" : `due ${card.dueAt.slice(0, 10)}`}
                </span>
              </div>
              {revealed[card.id] ? (
                <div className="mt-2 space-y-1.5 text-sm text-muted-foreground">
                  <p>{card.answer}</p>
                  {card.example ? <p className="rounded-md bg-secondary/60 p-2 text-xs">Example: {card.example}</p> : null}
                  <p className="text-[11px]">Reviews: {card.reviewCount} · correct: {card.correctCount}</p>
                </div>
              ) : (
                <button type="button" className="mt-2 text-xs font-medium text-primary underline-offset-4 hover:underline" onClick={() => setRevealed((previous) => ({ ...previous, [card.id]: true }))}>
                  Reveal answer
                </button>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {card.status !== "UNDERSTOOD" ? (
                  <>
                    <Button size="sm" variant="outline" onClick={() => review(card.id, true)} disabled={pending}>Recalled</Button>
                    <Button size="sm" variant="outline" onClick={() => review(card.id, false)} disabled={pending}>Missed</Button>
                    <Button size="sm" variant="outline" onClick={() => understand(card.id, true)} disabled={pending}>Understood</Button>
                  </>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => understand(card.id, false)} disabled={pending}>Revise again</Button>
                )}
                <Button size="sm" variant="destructive" onClick={() => remove(card.id)} disabled={pending}>Delete</Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Scheduling is a documented Leitner system (boxes 1–5, intervals 1/2/4/8/16 days). Opening a card or a streak never claims mastery — “understood” is always your explicit mark.
      </p>
    </div>
  );
}
