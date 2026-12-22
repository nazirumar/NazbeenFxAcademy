import { describe, expect, it } from "vitest";
import { gradeQuestion } from "@/modules/courses/grading";
import { questionSchema } from "@/modules/courses/schemas";

const baseQuestion = {
  id: "q1",
  type: "NUMERICAL",
  points: 10,
  numericAnswer: 2.5,
  numericTolerance: 0.1,
  options: [],
};

describe("assessment authoring validation (C5)", () => {
  it("requires exactly one correct option for single-choice and true/false", () => {
    expect(
      questionSchema.safeParse({
        type: "SINGLE_CHOICE",
        prompt: "Which answer is right?",
        options: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: false }],
      }).success,
    ).toBe(true);
    expect(
      questionSchema.safeParse({
        type: "SINGLE_CHOICE",
        prompt: "Which answer is right?",
        options: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: true }],
      }).success,
    ).toBe(false);
    expect(
      questionSchema.safeParse({
        type: "TRUE_FALSE",
        prompt: "Is this statement true?",
        options: [{ text: "True", isCorrect: true }, { text: "False", isCorrect: false }],
      }).success,
    ).toBe(true);
    expect(
      questionSchema.safeParse({
        type: "TRUE_FALSE",
        prompt: "Is this statement true?",
        options: [{ text: "True", isCorrect: true }],
      }).success,
    ).toBe(false);
  });

  it("requires at least one correct and one incorrect option for multiple choice", () => {
    expect(
      questionSchema.safeParse({
        type: "MULTIPLE_CHOICE",
        prompt: "Select all valid entries",
        options: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: false }],
      }).success,
    ).toBe(true);
    expect(
      questionSchema.safeParse({
        type: "MULTIPLE_CHOICE",
        prompt: "Select all valid entries",
        options: [{ text: "A", isCorrect: true }, { text: "B", isCorrect: true }],
      }).success,
    ).toBe(false);
    expect(
      questionSchema.safeParse({
        type: "MULTIPLE_CHOICE",
        prompt: "Select all valid entries",
        options: [{ text: "A", isCorrect: false }, { text: "B", isCorrect: false }],
      }).success,
    ).toBe(false);
  });

  it("validates numerical answers and rejects non-finite values", () => {
    expect(questionSchema.safeParse({ type: "NUMERICAL", prompt: "Enter the value", numericAnswer: 4.25 }).success).toBe(true);
    expect(questionSchema.safeParse({ type: "NUMERICAL", prompt: "Enter the value" }).success).toBe(false);
    expect(
      questionSchema.safeParse({ type: "NUMERICAL", prompt: "Enter the value", numericAnswer: Number.NaN }).success,
    ).toBe(false);
    expect(
      questionSchema.safeParse({
        type: "SHORT_ANSWER",
        prompt: "Explain the concept",
        options: [{ text: "Unexpected", isCorrect: true }],
      }).success,
    ).toBe(false);
  });
});

describe("server-side numeric grading hardening (C5)", () => {
  it("rejects non-finite answers and tolerances", () => {
    expect(gradeQuestion(baseQuestion, { questionId: "q1", numericAnswer: Number.NaN }).isCorrect).toBe(false);
    expect(gradeQuestion(baseQuestion, { questionId: "q1", numericAnswer: Number.POSITIVE_INFINITY }).isCorrect).toBe(false);
    expect(
      gradeQuestion({ ...baseQuestion, numericTolerance: Number.NaN }, { questionId: "q1", numericAnswer: 2.5 }).isCorrect,
    ).toBe(true);
    expect(gradeQuestion(baseQuestion, { questionId: "q1", numericAnswer: 2.55 }).pointsAwarded).toBe(10);
    expect(gradeQuestion(baseQuestion, { questionId: "q1", numericAnswer: 2.7 }).pointsAwarded).toBe(0);
  });
});
