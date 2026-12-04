# Neon deployment

The app runs on any PostgreSQL, but this branch (`production`,
`br-holy-bar-be9mwu0r`) also has Neon's platform services enabled. All values
below are written by `neon env pull`; none are required for the app to boot, and
each feature degrades honestly when its variables are missing.

```
Project: weathered-flower-87532928
Branch:  production (br-holy-bar-be9mwu0r)
Region:  aws-us-east-2
```

## Services and where they are wired

| Service | Code | Behaviour when unset |
| --- | --- | --- |
| Postgres | `DATABASE_URL` → `src/lib/db.ts`, 19 migrations applied | Required; the app cannot start. |
| AI Gateway | `src/lib/ai/provider.ts` (`AI_PROVIDER=neon`, `AI_BASE_URL=<gateway>/v1`, bearer `NEON_AI_GATEWAY_TOKEN`) | AI surfaces show "not configured". Optional `AI_FALLBACK_PROVIDER=groq` is tried once when the gateway fails. |
| Object Storage | `src/lib/object-storage.ts` (S3 client, path-style) → `src/lib/storage.ts` (journal screenshots) and `src/modules/live/materials.ts` (live resources) | Falls back to the local `.data/` driver in development; production reports storage unavailable. |
| Realtime | `src/lib/realtime.ts` seals `select … from notifications where "userId" = $1`; `src/components/dashboard/notification-live-signal.tsx` subscribes and refreshes the bell | Notification bell keeps its 60-second poll. |
| Functions | `functions/maintenance.ts`, declared in `neon.ts`, nightly `schedule` trigger (03:15 UTC) | The app is unaffected; cleanup simply does not run. |
| Auth | `src/app/api/neon-auth/[...path]/route.ts` proxies Managed Auth; app sessions stay Auth.js | The proxy returns 503 with `auth_not_configured`. |

### AI Gateway

`AI_PROVIDER=neon` sends OpenAI-compatible requests to the branch gateway with
`NEON_AI_GATEWAY_TOKEN`. The gateway needs model credits enabled on the org's
billing page; until then it answers with a credit error, so the optional
`AI_FALLBACK_*` provider (Groq by default) handles the request and the app keeps
working. Both providers are server-side only — the browser never sees a key. If
`AI_FALLBACK_MODEL` is changed, pick a model the key actually exposes (for
example `openai/gpt-oss-20b`).

### Auth boundary

Application sign-in, roles and permissions remain Auth.js + Prisma
(`src/lib/auth.ts`, `src/lib/authorization.ts`). Neon Auth is provisioned as an
additional managed identity surface and is reachable at
`/api/neon-auth/*` (for example `GET /api/neon-auth/get-session`). It is not a
replacement for the existing credentials login, and no app route authorizes
against it yet.

### Functions

`functions/maintenance.ts` runs next to Postgres using the injected
`DATABASE_URL`. Each nightly trigger deletes:

- expired Auth.js sessions and verification tokens;
- read notifications older than 180 days.

It accepts Neon trigger deliveries only (`parseTriggerDelivery` verifies the
`x-neon-trigger-invocation-id` header), so the public URL cannot be used for
arbitrary work.

```bash
neon functions get maintenance     # invocation URL
neon triggers list                 # schedule + next run
neon logs query --branch production --source function --since 1h
```

### Realtime

The server seals a parameterized query (never a general database handle) and the
browser receives a short-lived capability. `NEXT_PUBLIC_NEON_REALTIME_URL` is the
only public value; `NEON_REALTIME_SECRET` stays server-side. `next.config.ts`
adds the websocket origin to `connect-src`.

## Commands

```bash
neon status
neon env pull .env.local
neon deploy --env .env.local      # applies functions, triggers, buckets, auth, realtime
npm run db:deploy                # Prisma migrations (use DATABASE_URL_UNPOOLED)
```

Database URLs need `connect_timeout=30` in this environment: the branch's
compute wakes in ~6 s, which is longer than Prisma's default connect timeout.
