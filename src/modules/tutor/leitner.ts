/**
 * Leitner-box spaced repetition (Phase 09) — simple and documented:
 * 5 boxes with review intervals of 1/2/4/8/16 days. A correct recall moves
 * the card to the next box (due later); a miss returns it to box 1 (due
 * today/tomorrow). "Understood" is always an explicit user mark — opening a
 * card or a streak never claims mastery on its own.
 */

export const LEITNER_INTERVAL_DAYS: Record<number, number> = {
  1: 1,
  2: 2,
  3: 4,
  4: 8,
  5: 16,
};

export const MIN_BOX = 1;
export const MAX_BOX = 5;

export interface LeitnerState {
  box: number;
  dueAt: Date;
  lastReviewedAt: Date;
  reviewCount: number;
  correctCount: number;
  status: "REVIEWING" | "UNDERSTOOD";
}

/** Advances the box on a correct answer; resets to box 1 on a miss. */
export function applyReview(state: { box: number; reviewCount: number; correctCount: number; status: "REVIEWING" | "UNDERSTOOD" } | null, correct: boolean, now = new Date()): LeitnerState {
  const currentBox = state?.box ?? MIN_BOX;
  const box = correct ? Math.min(currentBox + 1, MAX_BOX) : MIN_BOX;
  const intervalDays = LEITNER_INTERVAL_DAYS[box] ?? 1;
  const dueAt = new Date(now.getTime() + intervalDays * 86_400_000);
  return {
    box,
    dueAt,
    lastReviewedAt: now,
    reviewCount: (state?.reviewCount ?? 0) + 1,
    correctCount: (state?.correctCount ?? 0) + (correct ? 1 : 0),
    status: state?.status ?? "REVIEWING",
  };
}

/** Cards due for review: box state + explicit UNDERSTOOD exclusion. */
export function isDue(state: { dueAt: Date; status: string }, now = new Date()): boolean {
  return state.status !== "UNDERSTOOD" && state.dueAt.getTime() <= now.getTime();
}
