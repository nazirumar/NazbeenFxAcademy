# Architecture

## Overview

Nazbeen Academy is a **modular monolith** built on Next.js 16 App Router. Business logic lives in
domain modules, UI lives in components, and a thin Data Access Layer mediates every database
read. Server Components are the default; Client Components are used only where interaction is
required (forms, navigation, theme, toasts).

```
Request → proxy.ts (edge, cookie presence only)
        → Route Group layout (server-side guard: requireAuthenticatedUser / requireMinimumRole)
        → Page (Server Component)
        → module queries (server-only, DTO-shaped)
        → Prisma → PostgreSQL
```

## Key decisions

### 1. Next.js 16 `proxy` instead of `middleware`

Next 16 deprecated the `middleware.ts` file convention in favor of `proxy.ts`
(`src/proxy.ts`). The proxy is deliberately minimal:

- It checks **session-cookie presence only** to bounce obviously-unauthenticated requests off
  protected routes and to keep signed-in users off the auth pages.
- It does **not** decode tokens or query the database — it must stay edge-safe and fast.
- Real authorization always happens server-side in layouts/pages/actions
  (`src/lib/authorization.ts`). A forged cookie passes the proxy but is rejected by `auth()`;
  this is covered by an E2E test (`tests/e2e/guards.spec.ts`).

### 2. Data Access Layer (per Next.js guidance)

`src/lib/authorization.ts` exposes `getCurrentUser()` (React `cache()`-wrapped): it verifies the
JWT session **and re-reads role/status from the database on every request**. Consequence: role
changes or suspensions take effect immediately without waiting for token expiry. Module queries
(`src/modules/*/queries.ts`) are `server-only` and return minimal DTOs.

### 3. Auth.js v5 with JWT sessions

Credentials authentication requires JWT sessions in Auth.js (database sessions do not work with
the credentials provider). The Prisma adapter is still configured, so OAuth/email providers can
be added later without a migration. JWT claims carry `id`, `role`, `status`; the database remains
the source of truth via `getCurrentUser()`.

### 4. Server Actions for mutations

Registration, login and logout are Server Actions in `src/modules/auth/actions.ts` (`"use
server"`), validated with the **same Zod schemas** the client forms use
(`src/modules/auth/schemas.ts`). One schema, two enforcement points.

### 5. Route groups mirror audiences

- `(marketing)` — public, no auth
- `(auth)` — public, redirects away when already signed in
- `(dashboard)` — `requireAuthenticatedUser()` in the layout
- `admin/` — `requireMinimumRole("ADMIN")` in the layout; individual pages can tighten with
  `requirePermission(...)`

Layout-level guards mean every nested route is protected without repeating code — and because
guards run on the server for each request, they cannot be bypassed from the client.

### 6. Honest-empty-state principle

Feature areas that are not built (courses, simulator, journal, payments, AI, community) render
explicit empty states naming the phase that will build them. No dead buttons, no fake data, no
invented statistics. Admin overview numbers are computed live from the database.

### 7. Configuration over magic

- Site copy/navigation/content live in `src/config/*` as typed data — marketing content and nav
  are reviewed in one place.
- Environment is validated once (`src/lib/env.ts`) and fail-fast.
- Logger (`src/lib/logger.ts`) is dependency-free, level-based, redacts sensitive keys, and is
  usable from both the app and scripts.

## Module map (implemented in Phase 01A)

| Module | Contents |
| --- | --- |
| `modules/auth` | roles.ts (pure RBAC model incl. `canManageTarget`/`isLastActiveSuperAdmin`), schemas.ts (pure Zod: auth, profile, preferences, goals, study), helpers.ts, actions.ts (register/login/forgot/reset/verify), account-actions.ts (email/password change, deletion) |
| `modules/users` | profile/preferences queries + **service.ts** (shared by actions and `/api/me` routes) |
| `modules/goals` | service.ts (goal CRUD, user-scoped) + actions.ts (form wrappers) |
| `modules/study` | service.ts (study-session recording with anti-inflation + aggregations) |
| `modules/dashboard` | queries.ts (overview aggregation), dto.ts |
| `modules/admin` | platform statistics, student list/detail queries, service.ts (status/role changes with permission + rank + last-super-admin rules), actions.ts, audit-log queries |
| `lib/tokens` | hashed single-use token generation (SHA-256 storage, constant-time compare) |
| `lib/api` | uniform JSON envelope + `requireApiUser`/`parseJsonBody` for route handlers |
| `lib/email` | provider interface (no-op until Resend is configured) + transactional templates |

Planned modules (created only when needed): `courses`, `payments`, `journal`, `simulator`,
`market`, `strategies`, `ai`, `community`, `notifications`.

## Caching note

`cacheComponents` is disabled for Phase 01A (`next.config.ts` comment explains why): all
authenticated pages read the session per request, and Cache Components would force Suspense
plumbing on every authed route. Revisit for public, cacheable pages in later phases.
