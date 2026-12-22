import { describe, expect, it } from "vitest";
import { gradeQuestion } from "@/modules/courses/grading";
import { decideCourseAccess } from "@/modules/courses/access";
import { generateVerificationId, slugify } from "@/lib/slug";
import { sanitizeLessonHtml } from "@/lib/sanitize";

const question = (overrides: Partial<Parameters<typeof gradeQuestion>[0]> = {}) => ({
  id: "q1",
  type: "SINGLE_CHOICE",
  points: 2,
  numericAnswer: null,
  numericTolerance: null,
  options: [
    { id: "a", isCorrect: false },
    { id: "b", isCorrect: true },
  ],
  ...overrides,
});

describe("gradeQuestion (objective grading is server-only)", () => {
  it("grades single choice exactly", () => {
    expect(gradeQuestion(question(), { questionId: "q1", selectedOptionIds: ["b"] })).toMatchObject({
      isCorrect: true,
      pointsAwarded: 2,
    });
    expect(gradeQuestion(question(), { questionId: "q1", selectedOptionIds: ["a"] })).toMatchObject({
      isCorrect: false,
      pointsAwarded: 0,
    });
  });

  it("requires exact sets for multiple choice", () => {
    const multi = question({
      type: "MULTIPLE_CHOICE",
      options: [
        { id: "a", isCorrect: true },
        { id: "b", isCorrect: true },
        { id: "c", isCorrect: false },
      ],
    });
    expect(gradeQuestion(multi, { questionId: "q1", selectedOptionIds: ["a", "b"] }).isCorrect).toBe(true);
    expect(gradeQuestion(multi, { questionId: "q1", selectedOptionIds: ["a"] }).isCorrect).toBe(false);
    expect(gradeQuestion(multi, { questionId: "q1", selectedOptionIds: ["a", "b", "c"] }).isCorrect).toBe(false);
  });

  it("grades true/false and numerical with tolerance", () => {
    const tf = question({ type: "TRUE_FALSE", options: [{ id: "t", isCorrect: true }, { id: "f", isCorrect: false }] });
    expect(gradeQuestion(tf, { questionId: "q1", selectedOptionIds: ["t"] }).isCorrect).toBe(true);

    const num = question({ type: "NUMERICAL", numericAnswer: 33, numericTolerance: 0.5, options: [] });
    expect(gradeQuestion(num, { questionId: "q1", numericAnswer: 33.2 }).isCorrect).toBe(true);
    expect(gradeQuestion(num, { questionId: "q1", numericAnswer: 34 }).isCorrect).toBe(false);
    expect(gradeQuestion(num, { questionId: "q1" }).isCorrect).toBe(false);
  });

  it("defers short answers to instructor grading", () => {
    const result = gradeQuestion(question({ type: "SHORT_ANSWER", options: [] }), {
      questionId: "q1",
      textAnswer: "because…",
    });
    expect(result).toMatchObject({ isCorrect: null, pointsAwarded: 0, requiresGrading: true });
  });
});

describe("decideCourseAccess (centralized access rules)", () => {
  const publishedFree = { status: "PUBLISHED", access: "FREE" };
  const publishedPremium = { status: "PUBLISHED", access: "PREMIUM" };
  const draft = { status: "DRAFT", access: "FREE" };
  const student = { role: "STUDENT" as const, enrolled: false };
  const enrolledStudent = { role: "STUDENT" as const, enrolled: true };
  const admin = { role: "ADMIN" as const, enrolled: false };

  it("published free courses are open to signed-in students", () => {
    expect(decideCourseAccess(student, publishedFree)).toEqual({ allowed: true, reason: "FREE" });
    expect(decideCourseAccess(null, publishedFree, { requireEnrollment: true })).toEqual({
      allowed: false,
      reason: "NOT_ENROLLED",
    });
  });

  it("enrollment unlocks any access tier", () => {
    expect(decideCourseAccess(enrolledStudent, publishedPremium)).toEqual({ allowed: true, reason: "ENROLLED" });
  });

  it("premium without entitlement is denied honestly", () => {
    expect(decideCourseAccess(student, publishedPremium, { requireEnrollment: true }).reason).toBe("PAYMENT_REQUIRED");
    expect(decideCourseAccess(student, publishedPremium, { requireEnrollment: true }).allowed).toBe(false);
  });

  it("drafts are never accessible to students — only managers", () => {
    expect(decideCourseAccess(student, draft).reason).toBe("NOT_PUBLISHED");
    expect(decideCourseAccess(admin, draft)).toEqual({ allowed: true, reason: "ADMIN" });
  });

  it("managers pass for any course", () => {
    expect(decideCourseAccess({ role: "INSTRUCTOR" as const, enrolled: false }, draft).allowed).toBe(true);
    expect(decideCourseAccess({ role: "MODERATOR" as const, enrolled: false }, publishedPremium).allowed).toBe(true);
  });
});

describe("slugify and verification ids", () => {
  it("slugifies titles deterministically", () => {
    expect(slugify("Reading Market Structure!")).toBe("reading-market-structure");
    expect(slugify("  --  Pips & Pipettes --  ")).toBe("pips-pipettes");
    expect(slugify("çéüst")).toBe("ceust");
    expect(slugify("###")).toBe("untitled");
  });

  it("generates unique NA-format verification ids", () => {
    const id = generateVerificationId();
    expect(id).toMatch(/^NA-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    const ids = new Set(Array.from({ length: 200 }, () => generateVerificationId()));
    expect(ids.size).toBe(200);
  });
});

describe("sanitizeLessonHtml (unsafe HTML is stripped)", () => {
  it("keeps educational structure", () => {
    const html = sanitizeLessonHtml("<h2>Title</h2><p>Text with <strong>bold</strong> and <a href='https://x.com'>link</a>.</p><ul><li>item</li></ul>");
    expect(html).toContain("<h2>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain('rel="noopener noreferrer nofollow"');
  });

  it("strips scripts, event handlers and javascript: URLs", () => {
    const dirty = "<p onclick='alert(1)'>ok</p><script>alert(1)</script><a href='javascript:alert(1)'>x</a><img src='https://x.com/i.png' onerror='alert(1)'>";
    const clean = sanitizeLessonHtml(dirty);
    expect(clean).not.toContain("script");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("javascript:");
  });

  it("requires HTTPS for lesson links and images", () => {
    const clean = sanitizeLessonHtml('<a href="http://example.com/a">link</a><img src="http://example.com/i.png" alt="i">');
    expect(clean).not.toContain("http://");
    expect(clean).toContain(">link</a>");
  });

  it("drops style and iframe tags entirely", () => {
    const clean = sanitizeLessonHtml("<style>body{}</style><iframe src='https://evil.example'></iframe><p>hi</p>");
    expect(clean).not.toContain("<style");
    expect(clean).not.toContain("iframe");
    expect(clean).toContain("<p>hi</p>");
  });
});
