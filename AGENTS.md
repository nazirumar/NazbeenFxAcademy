<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Nazbeen Academy — agent notes

Single Next.js 16 App Router app (React 19, TypeScript, Tailwind 4, Prisma/Postgres, Auth.js v5). Use npm (`package-lock.json`); Node >= 20.9 (CI uses 22). Modular monolith, no workspace packages.

## First commands

- `npm install` — postinstall runs `prisma generate`.
- Fresh checkout or new routes: run `npx next typegen` before `npm run typecheck`. Next 16 writes the `PageProps`/`LayoutProps`/`RouteContext` globals to `.next/types` only when a `next` command runs; plain `tsc` fails without it.
- `npm run lint` (CI adds `--max-warnings=0`), `npm run format`.
- Focused tests: `npx vitest run tests/unit/<file>.test.ts`; `npx playwright test tests/e2e/<spec>.ts`.

## Architecture & auth

- Route groups: `(marketing)`/`(auth)` public, `(dashboard)` auth, `admin/` ADMIN+, `instructor/` INSTRUCTOR+; the protected layouts apply the server guard.
- `src/proxy.ts` is the Next 16 edge guard; there is no `middleware.ts`. It checks session-cookie presence only — do not add JWT decoding or authorization there. Real checks live in `src/lib/authorization.ts`.
- `getCurrentUser()` re-reads role/status from the DB every request. Use `requireAuthenticatedUser`/`requireMinimumRole`/`requirePermission` in pages/layouts; API routes use `getCurrentUser`/`requireApiUser` and return 401/403.
- Auth pages intentionally do not redirect signed-in users; cookie-presence redirects would loop on a corrupt cookie.
- Roles/permissions: `src/modules/auth/roles.ts` is pure/client-safe (STUDENT < MEMBER < MENTOR < INSTRUCTOR < MODERATOR < ADMIN < SUPER_ADMIN). Use `hasPermission`/`requirePermission` for feature access.
- Server Actions are `src/modules/*/actions.ts` (`"use server"`) and share Zod schemas with the client (`src/modules/*/schemas.ts`).
- JSON API routes are `src/app/api/**`; use the `{ ok, data }` / `{ ok, error }` envelope from `src/lib/api.ts`. Resolve user IDs from the session, never request bodies.
- Import the singleton `db` from `src/lib/db.ts`; don't construct `PrismaClient` in app code (scripts/tests may).

## Conventions

- No fake data, dead buttons or simulated integrations; unconfigured features show a truthful empty/"not configured" state.
- Money is integer minor units (billing `Int`, journal `BigInt`); prices/rates use `Decimal` columns (e.g. `(18,8)`). No floats for money.
- Time logic (sessions, streaks, appointments) must be DST-safe via IANA zones/`Intl`, not fixed offsets.
- Uploads default under `.data/` (gitignored) and are served only through ownership-checked routes; never put user uploads in `public/`.
- Marketing copy/nav live in `src/config/*`. Use `logger` from `src/lib/logger.ts` (JSON, redacts secret-like keys) instead of raw `console`.

## Environment & database

- Copy `.env.example` to `.env`. Only `DATABASE_URL` (PostgreSQL) and `AUTH_SECRET` (32+ chars) are required; optional integrations (Resend, Paystack, AI, Finnhub, storage) degrade honestly when unset.
- `src/lib/env.ts` validates at startup and is `server-only`; `.env.example` + `src/lib/env.ts` are the env source of truth.
- `npm run db:migrate` locally; `npm run db:deploy` for CI/production; `npm run db:generate` after schema edits.
- `npm run db:seed` runs only `prisma/seed.ts`: no-op unless `SEED_DEMO_DATA=true`; it creates only the demo student, never admins. Bootstrap admins with `npm run admin:create` (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, optional `ADMIN_ROLE`; it promotes existing users without changing their password).
- Standalone idempotent seeds (not wired into `db:seed`): `prisma/seed-plans.ts`, `seed-courses.ts`, `seed-community.ts`, `seed-live.ts`, `seed-learning.ts` (run each with `npx tsx prisma/<file>`). They populate the data DB-backed E2E expects. `seed-admin.ts` additionally fills every user-scoped table for `admin@example.com` (deterministic ids, safe to re-run; skips auth artifacts; uploads one real demo screenshot to the configured storage driver).
- After a fresh database, run `npx tsx scripts/apply-phase09-indexes.ts` once (tutor pg_trgm/full-text indexes).
- `prisma/schema.prisma` is large (125 models); migrations are additive — never edit migration history.

## Testing

- `npm run test` = Vitest over `tests/unit/**/*.test.{ts,tsx}` in Node. UI tests opt into jsdom with `// @vitest-environment jsdom`; `server-only` is stubbed so server modules import normally.
- DB tests do **not** self-skip: `tests/unit/*-db.test.ts` and `phase15-workflows-db.test.ts` use the real `DATABASE_URL` from `.env` and create/delete rows. Start Postgres, apply migrations, and never point `.env` at production.
- `npm run test:e2e` starts the dev server on :3100. Public/guard suites need no DB; `E2E_WITH_DB=1` enables DB suites (needs seeded data + admin). `E2E_PROD=1` needs `npm run build` first; `E2E_MOCK_AI=1` starts the local OpenAI-compatible mock.
- PowerShell: `$env:E2E_WITH_DB="1"; npm run test:e2e` — bash-style `E2E_WITH_DB=1 npm ...` will not work here.
- DB E2E defaults: admin `admin@nazbeen.example` / `Nazbeen-Admin-2026` (override with `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`); demo student comes from `SEED_DEMO_DATA=true`; other accounts (e.g. `instructor@nazbeen.example`) are hard-coded in specs.
- CI: `npx next typegen` → `tsc` → ESLint (`--max-warnings=0`) → `prisma migrate deploy` → `vitest run` → build; E2E is chromium-only on Postgres 17.

## Docs

- `README.md` is the current overview; `docs/` has per-domain notes (`architecture.md`, `database.md`, `security.md`, ...). Some are stale — `docs/roadmap.md` stops at Phase 08 and the env doc's AI key names lag. Trust `package.json`, `src/lib/env.ts`, and code over prose.
