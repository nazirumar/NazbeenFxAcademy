# Course engine & learning system

Phase 04 turned the typed sample catalog into a real course engine: DB-backed
courses, a curriculum builder, lesson delivery, enrollment, server-graded
assessments and verifiable certificates.

## Architecture

```
Course ─ modules ─ lessons ─ (attachments | quiz)
  │                                        │
  │                          QuizQuestion / QuizOption   ← answer keys live here (server-only)
  ├─ CourseEnrollment ─ LessonProgress                    ← per-student, user-scoped
  ├─ CourseInstructor (assignment = ownership)
  ├─ ContentRevision (publish-time curriculum snapshot)
  └─ Certificate (verificationId, revocation)
LearningPath ─ LearningPathCourse (ordered, required/optional)
```

- **Access** — `src/modules/courses/access.ts` is the single decision point
  (`decideCourseAccess` pure core + `resolveCourseAccess` / `resolveLessonAccess`
  server wrappers). Reasons: `FREE | ENROLLED | PREVIEW | ADMIN | INSTRUCTOR |
  PAYMENT_REQUIRED | NOT_PUBLISHED | NOT_AUTHORIZED | NOT_ENROLLED`. Payments
  are a later phase: premium without entitlement reports `PAYMENT_REQUIRED`
  honestly — nothing grants premium access from browser parameters.
- **Progress** — `completeLesson` runs in ONE transaction: idempotent
  completion, prerequisite check against the student's own records, progress
  recomputation (`completed required published lessons / total required
  published lessons × 100`), enrollment update, course completion, and
  certificate eligibility. Curriculum edits can never corrupt historical
  progress (recomputed from real rows every time).
- **Assessments** — questions/options/answer keys live server-side; the quiz
  player receives sanitized questions without `isCorrect`. `submitQuizAttempt`
  grades inside a transaction, enforces time limits (`expiresAt`) and attempt
  limits, and returns results only per the quiz's visibility rules.
  `SHORT_ANSWER` questions are stored with `requiresGrading` and graded by the
  assigned instructor (`gradeShortAnswer` re-checks ownership server-side).
- **Certificates** — issued only when required lessons are complete AND every
  published quiz on a required lesson is passed. One per user+course (unique),
  snapshotted names/titles, public `/verify/[certificateId]` page with
  revocation. Students can download a generated PDF
  (`/api/certificates/[verificationId]`) with an embedded font and a QR code
  that opens the verification page, and share the public link (copy or the
  native share sheet) with a generated Open Graph preview. Revoked
  certificates return `410` and never produce a PDF. They state clearly:
  educational completion, not a licence or performance guarantee.
- **Publishing** — `setCourseStatus(PUBLISHED)` validates content (published
  module + published lesson + descriptions) and writes a `ContentRevision`
  snapshot; later edits never reinterpret what a student completed or was
  graded on.

## Lesson content & media

- Lesson bodies are sanitized allowlisted HTML (`sanitize-html`); scripts,
  event handlers and `javascript:` URLs are stripped on save.
- Types: VIDEO / ARTICLE / PDF / AUDIO / QUIZ / EMBED / LIVE. Media are
  **references** (HTTPS URLs) resolved by `src/lib/media.ts` — no streaming
  server, no storage credentials. YouTube links normalize to the nocookie
  embed host; unknown embed hosts are rejected. Attachments download through
  an access-checked route (`/api/lessons/[lessonId]/attachments/[id]`) — the
  stored URL is never public.
- Local file upload waits for object storage (`STORAGE_*` env) — the UI says
  so honestly instead of faking an uploader.

## Authoring surfaces

- Admin: `/admin/courses` (CRUD + publish), `/admin/courses/[id]/{edit,
  curriculum, students}`, `/admin/categories`, `/admin/instructors`.
- Instructor: `/instructor` workspace — assigned courses only (ownership is
  re-verified in `assertCourseEditable` on every mutation), students,
  assessments + grading queue. Instructors cannot self-assign roles; role
  changes stay with Super Admins.
- Ordering is accessible by design: move up/down buttons (keyboard operable)
  instead of drag-and-drop.

## Seeded demo curriculum

`prisma/seed-courses.ts` (idempotent) creates the twelve categories, imports
the planned catalog courses as IN_REVIEW metadata, publishes **Forex
Foundations** with a complete 8-module demo curriculum (16 lessons, 3
assessments with real answer keys) and creates the seven learning paths.
Sample content is labelled (`isSample`) in the catalog, course page and
player. No instructors, reviews or performance claims are seeded.

```bash
npx tsx prisma/seed-courses.ts
```
