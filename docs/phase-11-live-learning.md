# Phase 11 — Live Classes, Webinars & Session Management

Status: **implemented and tested** (full suite 399/399 across 27 files, typecheck clean, lint clean, production build passing, live E2E suite 5/5).

"Learn the market. Master your process."

---

## 1. What Phase 11 adds

A complete live-learning system on top of the existing platform:

- Instructors/admins create, publish, schedule, reschedule, postpone, cancel, complete and duplicate live sessions (8 session types, admin-managed categories).
- Students discover sessions (list, calendar, featured), register (capacity + waitlist with race-safe atomic claims), receive idempotent reminders, join securely, check in, track attendance, give feedback, and watch permission-gated replays.
- Everything integrates with the existing auth, RBAC, entitlement engine (Phase 05), course engine (Phase 04), community (Phase 10), notification engine, email transport and audit logging. No existing system was rebuilt.

## 2. Architecture

```
src/modules/live/           service layer (all server-side)
  lifecycle.ts              pure state machine (transitions, derived LIVE/COMPLETED, check-in window, reminder offsets)
  time.ts                   pure timezone helpers + RFC 5545 ICS generator
  checkin.ts                check-in code generation + SHA-256 hashing
  access.ts                 the security core: view/register/join-content/management gates
  sessions.ts               CRUD, transitions, duplicate, listing, admin metrics
  registration.ts           transactional registration, capacity, waitlist, promotion
  attendance.ts             manual marking, check-in codes, reports, audit
  materials.ts              resources (storage driver) + replays (access resolution)
  reminders.ts              idempotent reminder jobs, sweeps, lifecycle notifications
  feedback.ts               participant feedback (1-5 ratings, update-in-place)
  providers.ts              meeting provider abstraction + URL validation
  community.ts              session ↔ Phase 10 discussion threading
  actions.ts / admin-actions.ts  "use server" entry points (Zod, rate limits, revalidate)
src/components/live/        client islands (registration, check-in, feedback, editor, attendance, materials)
src/app/(dashboard)/dashboard/live/…   student UI (8 routes)
src/app/instructor/live/…              instructor workspace (7 routes, INSTRUCTOR+ layout)
src/app/admin/live/…                   admin console (7 routes)
src/app/api/live/…                     secure join, upload, download, watch, CSV export, cron sweep
```

Server components everywhere; client components are small islands for actions that need interactivity.

## 3. Lifecycle model

Session status (stored): `DRAFT → PUBLISHED/SCHEDULED → LIVE → COMPLETED`, with `CANCELLED`/`POSTPONED` reachable from the active states and reinstate-with-new-date paths back to `PUBLISHED/SCHEDULED`. `COMPLETED` is terminal.

`deriveSessionStatus` (pure, unit-tested) computes the **effective** status from the time window, so a published session correctly behaves as LIVE inside its join window and COMPLETED after its end — without a cron process. Registrations are only accepted while a session is `PUBLISHED`, before its start, before its registration deadline, and never for cancelled/postponed sessions.

Registration status: `REGISTERED / WAITLISTED / CANCELLED / ATTENDED / ABSENT` (one row per student per session; re-registering after a cancellation re-activates it).
Replay status: `NOT_AVAILABLE / PROCESSING / AVAILABLE / RESTRICTED / REMOVED`.

## 4. Registration, capacity & waitlists (race-safe)

Capacity is enforced with an atomic conditional increment inside a transaction:

```ts
tx.liveSession.updateMany({
  where: { id, registrationCount: { lt: capacity } },
  data: { registrationCount: { increment: 1 } },
})
```

If the claim returns zero rows the seat is gone: the student goes to the waitlist (when enabled) or is rejected. Verified by the concurrency test (`tests/unit/live-db.test.ts`: 4 simultaneous registrations, capacity 2 → exactly 2 REGISTERED, count 2). Cancelling a seat atomically decrements and promotes the earliest waitlisted student in the same transaction; promotion notifies the student, creates their reminder jobs and writes audit rows. `registrationCount` can never be lowered below the current count via the editor.

## 5. Meeting providers & the secure join flow

- `LiveSessionProvider` models EXTERNAL_LINK / API / EMBEDDED drivers with per-provider domain allowlists (seeded: Zoom, Google Meet, Jitsi embeddable, plus a truthfully disabled API placeholder).
- Meeting URLs are validated at save time (https + provider domain allowlist) and stored server-only. They are **never rendered into page source** — the detail page has no meeting URL anywhere.
- Joining goes through `GET /api/live/sessions/[id]/join`, which re-validates on every request: authentication → session visibility → effective LIVE window (`joinWindowMinutes`) → participation (registration/assignment) → provider enabled + URL re-validated → 302 to the provider (or back to the page for allowlisted EMBEDDED providers such as Jitsi).
- API/OAuth drivers are a documented interface stub (`createMeetingViaApiDriver`) that reports "not configured" honestly — no simulated integrations.

## 6. Attendance

Registration never implies attendance. Records exist only when created by a method: `MANUAL_INSTRUCTOR`, `MANUAL_ADMIN`, or `CHECKIN_CODE` (a 6-digit code issued per session by its instructors; stored as SHA-256; accepted from the join window until 15 minutes after the scheduled end and never for completed/cancelled sessions). Manual marking and corrections write to the session audit log; admin actions are mirrored to the platform audit log. Attendance reports export as CSV (`/api/live/sessions/[id]/attendance-export`, managers only). Provider-imported join/leave data and verified durations are modeled (`joinAt`, `leaveAt`, `durationMinutes` nullable) but only populated when real provider data exists — never fabricated.

## 7. Replays & resources

Replay access is resolved server-side per view: `SESSION_ACCESS` (registered/attended), `COURSE_ONLY` (course access via Phase 04 resolvers), `MEMBERS`, plus staff. `PROCESSING`/`RESTRICTED`/`REMOVED` states are enforced; publishing AVAILABLE fans out replay notifications to registrants.

Resources follow the Phase 07 storage pattern: local-disk driver (`LIVE_RESOURCE_DIR`, dev default `.data/live-resources`), UUID+extension keys (no user input, no traversal surface), MIME allowlist (PDF/PNG/JPEG/WebP/TXT), 10 MB cap, magic-byte sniffing against the declared type. Bytes are served only through the access-checked download route. Without configured storage, production shows an honest "storage not configured" state (external links still work).

## 8. Reminders & notifications

Every reminder is a `LiveSessionReminder` row with a unique `(session, user, kind)` — creation is deduped (`skipDuplicates`) and the sweep (`runDueReminders`) sends each due job exactly once, records `sentAt`/`FAILED` honestly, and skips jobs for cancelled/postponed/finished sessions. Reminders are created on registration (24h/1h/15m offsets; past offsets are never scheduled), moved by reschedules (editor path and transition path both refresh pending jobs and notify registrants), and cancelled with the session.

Delivery: in-app always; email via the existing transport only when configured (the provider never reports a fake "sent"). The sweep runs opportunistically when members open live-learning pages (bounded, idempotent) and from `POST /api/live/reminders/run` (`Authorization: Bearer $LIVE_REMINDER_CRON_SECRET`) for real schedulers (Windows Task Scheduler, Vercel Cron). Without any scheduler, delivery happens when someone visits a live page — a documented limitation.

## 9. Access levels (membership integration)

`PUBLIC` (any member) · `MEMBERS` (registered users) · `PAID_MEMBERS` (active `LIVE_CLASSES_ACCESS` entitlement via the Phase 05 engine — added to the catalog + Prisma enum) · `COURSE_ENROLLED` (linked-course access via Phase 04 resolvers) · `PRIVATE` (assigned staff + admins). Every check re-runs server-side for pages, registration, join, resources, replays and downloads.

## 10. Community & course integration

A session can link one Phase 10 discussion thread. Instructors create the Q&A thread via the existing `createThread` service (all community rules — space access, course gating, moderation, sanitization — still apply). Course/lesson associations gate visibility when `COURSE_ENROLLED` is selected.

## 11. Database models (migration `20261202080000_phase11_live_sessions` + 2 enum migrations)

`LiveSession`, `LiveSessionInstructor`, `LiveSessionRegistration`, `LiveSessionAttendance`, `LiveSessionResource`, `LiveSessionRecording`, `LiveSessionReminder`, `LiveSessionProvider`, `LiveSessionFeedback`, `LiveSessionAuditLog`, `LiveSessionCategory` — with unique constraints (slug; session+user on registrations/attendance/feedback/reminders), indexes (status+startsAt, registration listings, reminder sweep), explicit cascade policies (registrations/attendance/reminders/resources cascade with the session; audit logs survive via SetNull; providers/categories/courses detach on delete), timestamps throughout, and new `NotificationType` values (`SESSION_*`) plus `EntitlementFeature.LIVE_CLASSES_ACCESS`. Migrations only — no `db push`.

## 12. Route map

Student: `/dashboard/live` (overview + opportunistic sweep), `/sessions`, `/calendar` (month grid + agenda), `/[slug]` (detail: schedule, local times, register/cancel, join, check-in, resources, replay, discussion, feedback, ICS), `/my-sessions`, `/attended`, `/replays`, `/resources`.
Instructor (INSTRUCTOR+ layout): `/instructor/live`, `/sessions`, `/new`, `/[id]` (edit + lifecycle), `/[id]/attendees`, `/[id]/attendance`, `/[id]/resources`.
Admin: `/admin/live`, `/sessions`, `/instructors`, `/registrations`, `/attendance`, `/providers`, `/settings`.
API: `/api/live/sessions/[id]/join`, `/api/live/sessions/[id]/attendance-export`, `/api/live/resources/upload`, `/api/live/resources/[id]/download`, `/api/live/recordings/[id]/watch`, `/api/live/reminders/run`.

Navigation: a "Live Learning" group in the dashboard sidebar, a "Live Learning" entry in the admin nav — no duplicated menus.

## 13. Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection (existing). |
| `AUTH_SECRET` | yes | Existing Auth.js secret. |
| `LIVE_RESOURCE_DIR` | no | Resource file storage root (dev default `.data/live-resources`; unset in production ⇒ uploads honestly unavailable). |
| `LIVE_REMINDER_CRON_SECRET` | no | Enables `POST /api/live/reminders/run` for external schedulers. |
| `RESEND_API_KEY` | no | Existing email transport; reminder emails only when present. |
| `NEXT_PUBLIC_APP_URL` | no | Used by the join route for absolute redirects. |

## 14. Seed

`npx tsx prisma/seed-live.ts` — idempotent: creates the 8 categories (Market Basics → Community Events) and 5 providers. It never creates sessions, registrations or statistics.

## 15. Admin & instructor quick guide

- **Instructor**: create a draft (`/instructor/live/new`) → publish (registration opens) → watch the workspace counts → during the live window students join from the session page; issue a check-in code and share it in the room → mark attendance (corrections audited) → upload resources/publish the replay (registrants notified) → optionally link a Q&A thread.
- **Admin**: `/admin/live` for real metrics; manage every session (including other instructors' drafts), promote waitlists, configure providers (domains/enabled) and categories. Only genuinely configured providers are usable; the API driver stays honestly disabled.

## 16. Testing report

- `tests/unit/live.test.ts` (23): transitions valid/invalid, derived states, check-in window, reminder offsets, ICS structure + line folding + no meeting URL, timezone validation, slug safety, check-in codes, meeting URL validation (http/off-domain/suffix spoofing), upload magic bytes + key format.
- `tests/unit/live-db.test.ts` (30, real database): CRUD validation, invalid transitions, reschedule (audited + reminder refresh + registrant notifications), capacity floor, duplicate, draft-only deletion, registration success/duplicate/deadline/cancelled-refusal, **true concurrent registration race** (Promise.all, capacity never exceeded), waitlist + transactional promotion + notifications + audit rows, manual promotion hands seats back, instructor IDOR, PAID_MEMBERS/COURSE_ENROLLED/PRIVATE/DRAFT gates, entitlement grant flow, meeting URL protection, join window, replay gating (participants/REMOVED/COURSE_ONLY), attendance (registration ≠ attendance, audited corrections, platform mirror, unauthorized refusals), check-in code flow end-to-end, reminder dedupe + exactly-once sweep + skip-on-cancel, upload validation (type/size/magic/traversal), feedback rules (participant-only, update-in-place, clamps, instructor summary), entitlement engine integration.
- `tests/e2e/live.spec.ts`: admin create → publish, workspace listing, guard for unauthenticated instructor access, student discovery → detail (**asserts the meeting URL is absent from page source**) → register → my-sessions → calendar → ICS link → cancel, honest empty states, admin overview/registrations/providers/settings rendering.
- Regression: the full existing suite still passes (399/399 total across 27 files).

## 17. Known limitations (honest)

- **Reminder delivery timing** needs a scheduler: without an external cron (or page visits to live-learning pages), due reminders wait. Point Windows Task Scheduler or a cron at `POST /api/live/reminders/run`.
- **Email** requires `RESEND_API_KEY`; otherwise only in-app notifications fire (recorded truthfully).
- **API/OAuth meeting providers** (Zoom/Teams API meeting creation, provider attendance import) are designed but intentionally not implemented — they require third-party credentials and are refused honestly until configured.
- **Embedded mode** works only for allowlisted embeddable providers (e.g. Jitsi); Zoom/Meet/Teams links always redirect, respecting provider restrictions.
- **Resource file storage** is local-disk; object storage plugs into the same driver later.
- **Browser push** was not implemented (no reliable, properly-permissioned push infrastructure exists in the project; in-app + email cover the triggers).
- Replay *files* are not uploaded through the platform; replays reference external https URLs (access-gated) — storage integration is future work.
