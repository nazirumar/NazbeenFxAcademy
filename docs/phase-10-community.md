# Phase 10 — Community, Discussion Forums & Student Collaboration

> Tagline: "Learn the market. Master your process."
>
> The community is **educational by design**: no signals, no profit claims, no
> price predictions, no solicitation. Moderation is real, auditable, and the
> guidelines are enforced.

## 1. Architecture overview

```
Student UI (/community/*)                    Admin UI (/admin/community/*)
        │ server actions (src/modules/community/actions.ts,
        │                      admin-actions.ts)
        ▼
Community service layer (src/modules/community/)
  access.ts        rules core: space/course access, community standing, blocks
  threads.ts       thread CRUD + feed + listing (access-filtered)
  posts.ts         replies, nesting cap, mentions, accepted answers, counters
  interactions.ts  reactions, bookmarks, follows (DB-unique, real counts)
  moderation.ts    reports, moderator queue, actions, audit mirror, blocking
  search.ts        two-phase PostgreSQL FTS (candidate ids → ranked SQL)
  spaces.ts        admin space management + global settings
  profiles.ts      community profiles, username claims, privacy
  notifications.ts fan-out on the Phase 03 notification engine
  markdown.ts      marked → sanitize-html (rendered once, at write time)
  text.ts          pure validation: mentions, usernames, tags, depth caps
```

Reused from earlier phases (not rebuilt): Auth.js session + RBAC helpers and
the `community:moderate` permission (MODERATOR+), the `Notification` engine +
notification center UI, `writeAudit`, `rateLimit`/`API_RATE_LIMITS`,
`sanitize-html`, the `Profile` model, Phase 04 course access resolvers
(`resolveCourseAccess`/`resolveLessonAccess`), vitest + Playwright.

## 2. Database models (migration `20261202070000_phase10_community`)

`CommunitySpace`, `DiscussionThread`, `DiscussionPost` (self-relation for
threading with an explicit `depth` column), `DiscussionReaction`
(unique per user+target — non-null `targetId` dedupe key), `DiscussionBookmark`,
`SpaceFollow`, `DiscussionFollow`, `DiscussionMention`, `CommunityReport`
(dedupe index, no FK so report history survives content deletion),
`ModerationAction` (immutable history), `CommunityBlock`, `CommunitySettings`
(singleton row). Extended: `Profile` (username, interests, experienceLevel,
communityVisible, activityVisible, communityStatus, communitySuspendedUntil),
`UserPreference.notifyCommunity`, `NotificationType` (+6 community types).

The migration also creates the search index:
`gin (to_tsvector('english', title || ' ' || "bodyPlain"))` on
`discussion_threads` (plain PostgreSQL — no extension required).

Apply on a fresh database: `npx prisma migrate deploy` then
`npx tsx prisma/seed-community.ts` (idempotent — creates only missing spaces).

## 3. Content pipeline & safety

- Markdown is rendered **once on the server at write time**:
  `marked → sanitize-html (strict allowlist) → stored bodyHtml`.
  Stored HTML is always sanitizer output; templates render it without further
  processing. Raw HTML, scripts, event handlers, `javascript:`/`data:` URLs,
  protocol-relative image hosts are all stripped (unit-tested).
- Links get `rel="nofollow noopener noreferrer"`; images allow **https only**.
- `bodyPlain` (tag-stripped text) powers search; snippets come from it.
- Reply nesting is capped at **4 levels** (`MAX_REPLY_DEPTH`) — the service
  rejects deeper replies, so rendering can never recurse unboundedly.
- Thread counters (`replyCount`, `reactionCount`, `lastPostAt`) are
  maintained transactionally and adjusted only on real status changes.

## 4. Routes

| Route | Purpose |
| --- | --- |
| `/community` | feed across readable spaces (filters: type, tag, unanswered, sort, page) |
| `/community/spaces`, `/spaces/[slug]` | space grid + per-space discussion lists |
| `/community/discussions/[id]` | detail, sanitized body, reactions, threaded replies, Q&A accept |
| `/community/new` | editor (supports `?lessonId=` from the lesson player, `?spaceId=`) |
| `/community/search` | FTS + filters (space/type/tag/unanswered/sort) + pagination |
| `/community/bookmarks` | saved discussions |
| `/community/notifications` | community notification center |
| `/community/guidelines` | guidelines + admin-authored rules |
| `/community/u/[username]` | community profile (privacy-controlled) |
| `/community/settings/blocked` | block management |
| `/admin/community` (+`/spaces`, `/reports`, `/moderation`, `/members`, `/settings`) | admin management (layout requires ADMIN) |

The old Phase 03 placeholder `/dashboard/community` redirects to `/community`;
the lesson player links "Discuss this lesson" → `/community/new?lessonId=…`.

## 5. Permissions

- Reading: any authenticated member for GENERAL spaces; **COURSE spaces
  require enrollment/entitlement** resolved with the Phase 04 resolvers —
  staff can read for moderation. Removed content: moderators + author only.
- Posting: community standing must be ACTIVE (`CommunityStatus` — suspension
  and ban enforced in the service layer), space must be ACTIVE and accept
  posts (`OPEN` or `STAFF_ONLY`), course spaces require course access.
  `ANNOUNCEMENT` type is staff-only. Global `CommunitySettings.postingEnabled`
  can close posting honestly.
- Moderation: `community:moderate` (MODERATOR+) enforced in the service layer;
  community bans require ADMIN. All admin UI sits under the ADMIN-gated layout.
- Q&A acceptance: thread author (or moderator), QUESTION-type only.

## 6. Blocking (documented, consistent rules)

A block in **either direction** means, for both members: content of the other
member is excluded from feeds/search/lists; replies to each other's content
are rejected; mention rows are not created and no notifications are delivered;
reaction targets of the other member cannot be set. One member cannot
self-block. Blocks are manageable at `/community/settings/blocked`.

## 7. Reporting & moderation

Report reasons: spam, scam, harassment, abusive content, misleading financial
claims, privacy violation, inappropriate content, other. One **OPEN** report
per reporter per target (re-reporting after dismissal is allowed). Moderators
review the queue, dismiss, or remove content / warn / suspend community
privileges / ban (admin). Every action writes an immutable `ModerationAction`
row, is mirrored to the platform audit log (`writeAudit`), and sends a
moderation notice to the affected member. Removal is soft (`REMOVED`) and
restoreable; counters stay consistent.

## 8. Notifications

Built on the existing engine (`createNotification`). Events: reply to your
post, reply in a followed thread, mention, answer accepted, new discussion in
a followed space, moderation notice. Rules: actors never self-notify, blocks
suppress delivery, `UserPreference.notifyCommunity=false` suppresses all
community notifications, recipients are deduped per event, mention rows are
DB-unique per (post, mentioned user).

## 9. Search

Two-phase PostgreSQL FTS (the Phase 09 architecture): Prisma collects
candidate ids **with all access filters baked in** (ACTIVE spaces, course
entitlements, blocked authors, VISIBLE threads), then a parameterized raw SQL
ranks them with `websearch_to_tsquery` + `ts_rank`; full rows are fetched via
Prisma. Queries under 3 characters (or zero FTS hits) fall back to title
substring search. Private course discussions can never surface for
non-enrolled members regardless of the query.

## 10. Community profiles & privacy

`/dashboard/profile` → community section: @username (validated, unique,
reserved words blocked), interests, self-selected experience level
(never implies skill or profitability), and two privacy toggles:
`communityVisible` (profile page hidden from other members) and
`activityVisible` (activity list replaced by an honest "activity private"
note). Emails, roles, account status and journal data are never part of the
community profile payload.

## 11. Spaces (seeded idempotently, no fabricated content)

Forex Beginners, Forex Fundamentals, Technical Analysis, Smart Money Concepts,
ICT Concepts, CRT, Risk Management, Trading Psychology, Strategy Development,
Trading Journals, Academy Announcements (staff-posted), Course Discussions.
Admins create/edit/reorder/archive spaces and can bind spaces to courses.
The seed creates spaces only — never discussions, users, counts or
testimonials.

## 12. Security summary

Server-side auth on every route/action; IDOR-proof ownership checks
(cross-user edit/delete/reaction tested); course entitlement checks on spaces,
threads, replies and search; XSS-safe write-time rendering; rate limits
(`communityThread` 10/h, `communityPost` 40/h, `communityMutate` 120/h,
`communityReact` 120/h, `communityReport` 15/h, `communityProfile` 10/h —
env-overridable via `RATE_LIMIT_*`); audit + moderation history; attachments
are NOT implemented in Phase 10 (see limitations).

## 13. Environment variables

No new required variables. Optional overrides:
`RATE_LIMIT_COMMUNITY_THREAD`, `RATE_LIMIT_COMMUNITY_POST`,
`RATE_LIMIT_COMMUNITY_MUTATE`, `RATE_LIMIT_COMMUNITY_REACT`,
`RATE_LIMIT_COMMUNITY_REPORT`, `RATE_LIMIT_COMMUNITY_PROFILE` (per hour).

## 14. Tests (executed — see final report for the run of record)

- `tests/unit/community.test.ts` — 14 pure-function tests: XSS/sanitizer
  vectors, mention parsing, username/tag validation, depth caps.
- `tests/unit/community-db.test.ts` — 13 service-level tests against the real
  database: IDOR, nesting caps, reaction uniqueness, bookmark/follow dedupe,
  accepted-answer rules, premium-course denial+allowance, feed/search
  visibility, symmetric blocking (visibility/replies/mentions/notifications),
  report dedupe, moderation + audit mirror, ban/suspend gates, profile privacy.
- `tests/e2e/community.spec.ts` — full student loop + admin moderation flow.

## 15. Known limitations

- **Attachments/uploads are not implemented** (spec made them conditional;
  no file storage is configured in this deployment). Posts support https
  images via Markdown instead.
- Moderators (non-admin) have service-level permissions but the admin UI is
  gated by the existing ADMIN layout — moderator-specific UI can come later.
- Search is lexical (FTS), not vector-based.
- Mentions resolve exact @username tokens typed at post time (no autocomplete).
- Report dedupe is per reporter+target while OPEN (by design, DB-indexed).
