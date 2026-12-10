# API — `/api/me` and friends

All authenticated endpoints resolve the user from the **session** (never from client input),
validate payloads with Zod and return a uniform envelope:

```json
{ "ok": true, "data": { ... } }
{ "ok": false, "error": { "code": "NOT_FOUND", "message": "…" } }
```

Status codes: 200/201 success · 400 `BAD_REQUEST`/`VALIDATION` · 401 `UNAUTHORIZED` ·
403 `FORBIDDEN` · 404 `NOT_FOUND` (also used for cross-user ids — no existence leak) ·
409 `CONFLICT` · 429 `RATE_LIMITED`.

Rate limits (per user, in-memory single-instance): profile 20/h, preferences 30/h, goals 30/h,
study sessions 40/h, notifications 60/h.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness + database check (public) |
| GET | `/api/me` | Session user summary (profile, preferences, unread count) |
| GET | `/api/me/profile` | Identity + profile fields |
| PATCH | `/api/me/profile` | Update display name, bio, timezone, language, country — **never** role/status/email (schema strips unknown keys) |
| GET | `/api/me/preferences` | Workspace preferences (row created lazily) |
| PATCH | `/api/me/preferences` | Persist theme/timezone/language/daily goal + notification toggles |
| GET | `/api/me/goals` | List learning goals (own) |
| POST | `/api/me/goals` | Create a goal |
| PATCH | `/api/me/goals/[id]` | Edit / complete / archive (own) |
| DELETE | `/api/me/goals/[id]` | Delete (own) |
| GET | `/api/me/activity` | Activity feed, `?page=&perPage=` (max 50) |
| GET | `/api/me/study-sessions` | Last 14 days of tracked sessions |
| POST | `/api/me/study-sessions` | Report a tracked chunk — see anti-inflation below |
| GET | `/api/me/notifications` | `?page=&perPage=&unread=1` or `?take=` for the dropdown |
| PATCH | `/api/me/notifications/[id]` | Mark read/unread (own only) |
| POST | `/api/me/notifications/read-all` | Mark all read |
| GET | `/api/me/sessions` | Current-session facts + JWT limitation note |
| POST | `/api/me/sessions` | "Sign out everywhere" (bumps `sessionVersion`) |

## Study-session anti-inflation

`POST /api/me/study-sessions` accepts `{ durationSeconds, startedAt, relatedCourseId? }` and
enforces, server-side (independently of the client tracker):

- `startedAt` must be in the past and no older than 1 hour;
- duration is clamped to **30 s … 3600 s** (over-long reports are accepted at the cap and the
  response reports `clamped: true`);
- daily total (UTC day) capped at **8 h** — further reports 409;
- per-user rate limit 40/h.

Dashboard stats (study time, weekly chart, goal progress) derive exclusively from these clamped,
capped rows. The client tracker only counts seconds with a visible tab and posts 5-minute
chunks, so tampering with it cannot inflate learning statistics.

## Data isolation

Every query is scoped by the session user id (`where: { userId }` or `findFirst({ userId })`).
Foreign ids resolve to `404 NOT_FOUND` — never another student's data, never a 403 that would
confirm existence. Covered by E2E (`tests/e2e/workspace.spec.ts`).

## Course-engine endpoints (Phase 04)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/courses` | Published catalog (public) |
| POST | `/api/courses` | Enroll the signed-in student by `{ slug }` — duplicate-safe, premium → 402 `PAYMENT_REQUIRED`, drafts → 403 |
| GET | `/api/lessons/[lessonId]` | Access-checked lesson facts (no content body) |
| POST | `/api/lessons/[lessonId]` | Complete a lesson — access + enrollment + prerequisites enforced server-side; progress recomputed transactionally; idempotent |
| POST | `/api/lessons/[lessonId]/playback` | Save resume position (clamped) |
| GET | `/api/lessons/[lessonId]/attachments/[attachmentId]` | Access-checked attachment download (302 to reference) |
| POST | `/api/quizzes/[quizId]/attempts` | Start/resume an attempt — returns questions WITHOUT the answer key |
| GET | `/api/quizzes/[quizId]/attempts` | Own attempt history |
| POST | `/api/quiz-attempts/[attemptId]` | Submit — server-side grading in a transaction; duplicate submissions return the stored result |
| GET | `/api/certificates/[verificationId]` | Public certificate PDF (404 unknown, 410 revoked) |

Authoring (admin/instructor) runs through server actions in
`src/modules/courses/actions.ts` with permission + ownership re-verification;
certificates verify at `/verify/[verificationId]` (public page).

## Admin endpoints

There are no admin REST endpoints; admin mutations run through server actions
(`src/modules/admin/actions.ts`) with permission re-verification and audit logging. Admin reads
(`listStudents`, `getStudentDetail`, `getAuditLogs`) live in `src/modules/admin/` and are called
only from permission-guarded server components.
