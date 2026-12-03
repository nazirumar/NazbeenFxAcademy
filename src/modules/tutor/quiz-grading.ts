import "server-only";

/**
 * Practice-quiz grading (Phase 09).
 *
 * Objective types (SINGLE_CHOICE, MULTIPLE_CHOICE, TRUE_FALSE,
 * SHORT_ANSWER) are graded DETERMINISTICALLY here — identical semantics for
 * every attempt, no model involved. CONCEPT questions are graded by the AI
 * with explicit limitations stored alongside the result ("AI-assisted
 * grading; may disagree with an instructor; not used for certificates").
 */

export type PracticeQuestionType = "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER" | "CONCEPT";

export interface QuestionSpec {
  id: string;
  type: PracticeQuestionType;
  prompt: string;
  options?: { label: string; text: string }[] | null;
  correctAnswer: unknown;
  explanation?: string | null;
  points: number;
  sourceRef?: unknown;
}

export interface AnswerResult {
  questionId: string;
  correct: boolean | null; // null = AI-assisted (descriptive)
  pointsAwarded: number;
  studentAnswer: unknown;
  aiNotes?: string | null;
}

export interface GradeOutcome {
  results: AnswerResult[];
  scorePercent: number;
  aiAssistedCount: number;
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.。?!]$/, "");
}

function gradeObjective(question: QuestionSpec, answer: unknown): boolean {
  const correct = question.correctAnswer;
  switch (question.type) {
    case "SINGLE_CHOICE": {
      return typeof answer === "string" && typeof correct === "string" && answer === correct;
    }
    case "TRUE_FALSE": {
      return typeof answer === "boolean" && answer === correct;
    }
    case "MULTIPLE_CHOICE": {
      if (!Array.isArray(answer) || !Array.isArray(correct)) return false;
      const a = [...answer].sort().join("|");
      const c = [...(correct as string[])].sort().join("|");
      return a.length > 0 && a === c;
    }
    case "SHORT_ANSWER": {
      if (typeof answer !== "string" || typeof correct !== "string") return false;
      const normalizedAnswer = normalizeText(answer);
      const accepted = String(correct).split("|").map((variant) => normalizeText(variant)).filter(Boolean);
      return accepted.includes(normalizedAnswer);
    }
    default:
      return false;
  }
}

/**
 * Grades a full attempt. Objective questions first (deterministic);
 * CONCEPT questions are left to the caller's AI-assisted pass — they are
 * marked null here and excluded from the deterministic score, then merged
 * with `aiNotes` by the service layer.
 */
export function gradeAttempt(questions: QuestionSpec[], answers: Record<string, unknown>): GradeOutcome {
  const results: AnswerResult[] = [];
  // The deterministic score covers OBJECTIVE points only — CONCEPT points
  // enter the score after the (clearly-labelled) AI-assisted pass, so a
  // missing AI grader can never silently deflate a student's score.
  let pointsTotal = 0;
  let pointsAwarded = 0;
  let aiAssistedCount = 0;
  for (const question of questions) {
    if (question.type !== "CONCEPT") pointsTotal += question.points;
    const answer = answers[question.id];
    if (question.type === "CONCEPT") {
      aiAssistedCount += 1;
      results.push({
        questionId: question.id,
        correct: null,
        pointsAwarded: 0,
        studentAnswer: answer ?? null,
        aiNotes: null,
      });
      continue;
    }
    const correct = gradeObjective(question, answer);
    pointsAwarded += correct ? question.points : 0;
    results.push({ questionId: question.id, correct, pointsAwarded: correct ? question.points : 0, studentAnswer: answer ?? null });
  }
  const scorePercent = pointsTotal > 0 ? Math.round((pointsAwarded / pointsTotal) * 100) : 0;
  return { results, scorePercent, aiAssistedCount };
}

export const AI_GRADING_DISCLAIMER =
  "AI-assisted grading: the model compares your explanation with the reference answer and may disagree with an instructor's judgment. Practice scores are never used for course certificates.";

/** Validates the model's quiz JSON — fails closed on any malformed item. */
export function validateGeneratedQuiz(value: unknown, maxQuestions: number): {
  title: string;
  questions: {
    type: PracticeQuestionType;
    prompt: string;
    options: { label: string; text: string }[] | null;
    correctAnswer: unknown;
    explanation: string | null;
  }[];
} | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const title = typeof record.title === "string" ? record.title.trim().slice(0, 200) : "";
  if (title.length < 3) return null;
  if (!Array.isArray(record.questions) || record.questions.length === 0) return null;
  const questions: {
    type: PracticeQuestionType;
    prompt: string;
    options: { label: string; text: string }[] | null;
    correctAnswer: unknown;
    explanation: string | null;
  }[] = [];
  const seenPrompts = new Set<string>();
  for (const raw of record.questions.slice(0, maxQuestions)) {
    if (typeof raw !== "object" || raw === null) return null;
    const q = raw as Record<string, unknown>;
    const type = q.type;
    const prompt = typeof q.prompt === "string" ? q.prompt.trim() : "";
    if (typeof type !== "string" || !["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER", "CONCEPT"].includes(type)) return null;
    if (prompt.length < 10 || seenPrompts.has(prompt.toLowerCase())) return null;
    seenPrompts.add(prompt.toLowerCase());
    const explanation = typeof q.explanation === "string" ? q.explanation.trim().slice(0, 1000) || null : null;
    if (type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE") {
      if (!Array.isArray(q.options) || q.options.length < 3 || q.options.length > 6) return null;
      const options = q.options.map((option) => {
        if (typeof option !== "object" || option === null) return null;
        const o = option as Record<string, unknown>;
        if (typeof o.label !== "string" || typeof o.text !== "string" || o.text.trim().length === 0) return null;
        return { label: o.label.trim().slice(0, 4), text: o.text.trim().slice(0, 300) };
      });
      if (options.some((option) => option === null)) return null;
      const typedOptions = options as { label: string; text: string }[];
      const labels = typedOptions.map((option) => option.label);
      if (new Set(labels).size !== labels.length) return null;
      const correct = q.correctAnswer;
      if (type === "SINGLE_CHOICE" && (typeof correct !== "string" || !labels.includes(correct))) return null;
      if (type === "MULTIPLE_CHOICE") {
        if (!Array.isArray(correct) || correct.length < 1) return null;
        if (!correct.every((item) => typeof item === "string" && labels.includes(item))) return null;
      }
      questions.push({ type: type as PracticeQuestionType, prompt: prompt.slice(0, 1000), options: typedOptions, correctAnswer: correct, explanation });
    } else if (type === "TRUE_FALSE") {
      if (typeof q.correctAnswer !== "boolean") return null;
      questions.push({ type, prompt: prompt.slice(0, 1000), options: null, correctAnswer: q.correctAnswer, explanation });
    } else if (type === "SHORT_ANSWER") {
      if (typeof q.correctAnswer !== "string" || q.correctAnswer.trim().length < 1) return null;
      questions.push({ type, prompt: prompt.slice(0, 1000), options: null, correctAnswer: q.correctAnswer.trim().slice(0, 500), explanation });
    } else {
      if (typeof q.correctAnswer !== "string" || q.correctAnswer.trim().length < 3) return null;
      questions.push({ type: "CONCEPT", prompt: prompt.slice(0, 1000), options: null, correctAnswer: q.correctAnswer.trim().slice(0, 1500), explanation });
    }
  }
  if (questions.length === 0) return null;
  return { title, questions };
}

/** Validates generated flashcards — fails closed on malformed items. */
export function validateGeneratedFlashcards(value: unknown, maxCards: number): { question: string; answer: string; example: string | null }[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const cards: { question: string; answer: string; example: string | null }[] = [];
  const seen = new Set<string>();
  for (const raw of value.slice(0, maxCards)) {
    if (typeof raw !== "object" || raw === null) return null;
    const card = raw as Record<string, unknown>;
    const question = typeof card.question === "string" ? card.question.trim() : "";
    const answer = typeof card.answer === "string" ? card.answer.trim() : "";
    if (question.length < 5 || answer.length < 2) return null;
    const key = question.toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    cards.push({
      question: question.slice(0, 500),
      answer: answer.slice(0, 1500),
      example: typeof card.example === "string" && card.example.trim().length > 0 ? card.example.trim().slice(0, 800) : null,
    });
  }
  return cards.length > 0 ? cards : null;
}

/** Validates generated summaries — each section must be a real string. */
export function validateGeneratedSummary(value: unknown, kinds: string[]): Partial<Record<string, string>> | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const result: Partial<Record<string, string>> = {};
  let found = 0;
  for (const kind of kinds) {
    const item = record[kind];
    if (typeof item === "string" && item.trim().length > 10) {
      result[kind] = item.trim().slice(0, 5000);
      found += 1;
    }
  }
  return found > 0 ? result : null;
}
