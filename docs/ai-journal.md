# AI Journal Assistant (Phase 08)

An evidence-based learning assistant over the student's own trading journal.
The platform computes all metrics with the Phase 07 deterministic engines;
the AI (when a provider is configured) interprets those metrics and can
never invent trades, statistics, or prices. No trade instructions, no price
predictions, no live market claims — ever.

## Architecture

```
UI (8 routes) → server actions (ownership + entitlement + rate limits)
  → journal context service (Phase 07 engines, minimized data)
  → provider abstraction (OpenAI-compatible protocol, server-side creds only)
  → AIUsageRecord (token accounting, no prompt content stored)
```

- **Provider abstraction** (`src/lib/ai/provider.ts`): `openai` (OpenAI-compatible cloud),
  `groq` (OpenAI-compatible), `local` (any OpenAI-compatible local server, e.g. Ollama).
  Hard timeout (AbortController), one bounded retry on transient failures, normalized
  error codes (NOT_CONFIGURED / TIMEOUT / RATE_LIMITED / PROVIDER_ERROR) with
  prompt-free messages. Streaming is deliberately not used: server actions do not
  provide reliable secure streaming in this architecture; responses persist atomically.
- **Truthful unavailability**: without configuration the UI shows a clear
  "not configured" state, conversations and deterministic insights still work,
  and nothing is ever simulated as an AI response.
- **Versioned system prompt** (`src/modules/ai-journal/prompt.ts`, `2026-12-v1`):
  evidence-only claims, stated period/sample size, facts vs interpretation,
  sample-size honesty (<5 = very limited, 5–19 = preliminary, ≥20 = substantial),
  no significance claims, no profitability labels on small samples, no risk-increase
  advice, journal text fenced as untrusted DATA (JSON-escaped so it cannot break
  out of the data block).

## Journal context retrieval

`buildJournalContext(userId, filters)` — identity from the server session only;
filters validated with zod; account/strategy ownership verified; data built by
`loadAnalyticsRows` + `computePerformanceMetrics` + `breakdownBy` + mistake/review
queries. Notes/emotions included only when needed (`includeNotes`). Evidence
objects carry metric, value, period, relevant trade count, filters, limitations,
and owned trade references (links open only the user's own records).

## Evidence and confidence labels

Deterministic insights (insights page) are computed without any AI. Each carries
an evidence panel (metric, value, period, trade count, filters, limitations,
supporting-trade links) and a transparent strength label:

| Relevant closed trades | Label |
| --- | --- |
| < 5 | Very limited evidence |
| 5–19 | Preliminary pattern |
| ≥ 20 | More substantial recorded evidence |

Correlation is never presented as causation; no statistical significance is
claimed; strategies/setups are never labelled profitable on small samples.

## AI reviews (weekly / monthly / custom)

Section A — journal facts — is computed by Phase 07 engines and stored verbatim.
Section B — AI interpretation — is generated separately over Section A only,
labelled with provider/model and prompt version, and fails closed (a malformed
model answer yields nulls, never partial fabrication). Without a provider,
Section A is still saved and marked "deterministic only".

## Provider configuration

Server env only (names in `.env.example`; values never in code or DB):
`AI_PROVIDER` (`openai` | `groq` | `local`), `AI_API_KEY`, `AI_BASE_URL`,
`AI_MODEL`, `AI_TIMEOUT_MS`, `AI_MAX_OUTPUT_TOKENS`, `AI_TEMPERATURE`,
`AI_DAILY_REQUEST_LIMIT`, `AI_MONTHLY_TOKEN_LIMIT`. The admin AI Settings page
shows masked status. Keys are never sent to the browser or stored in the database.

## Usage limits

Per user: daily AI requests (default 30) and optional monthly token cap; both
env-configurable. Limits are checked before every provider call, enforced
server-side, and reported with clear feedback. Authenticated-API rate limits
are also env-overridable (`RATE_LIMIT_*` names in `.env.example`). Reaching a
limit never blocks the journal or deterministic analytics.

## Privacy

- Only the requesting user's rows enter a context; cross-user access is
  impossible at the query level (ownership 404s, E2E-tested).
- Data minimization: account names, broker labels, credentials, payment data
  never leave the server; trade notes are included only when the question needs them.
- Journal text is passed as JSON-escaped data inside a fenced block — prompt
  injection in notes cannot override the system prompt (unit-tested).
- Usage records store counts/model/status/timestamps only — never prompt content.
- Disclosure (AI settings page + reviews page): when a provider is configured,
  the selected journal context is processed by that external provider.
- Conversations are user-deletable individually or all at once.

## Testing

- **Unit (17 new; 283 total)**: provider config/status/masking, completion
  success/timeout/429/401/retry/malformed payload, prompt safety contract,
  injection fencing (hostile notes stay inside parseable JSON), history
  truncation, evidence thresholds, review-section parsing (fail closed).
  The suite caught a real BigInt-serialization bug that would have crashed chat.
- **E2E (15 new; desktop 86 total)**: all 8 routes gated for free users with
  server-enforced 403s, entitled dashboard with truthful provider status,
  provider-unavailable chat state, conversation lifecycle, deterministic
  insights with evidence labels, goals CRUD, deterministic review saves,
  cross-user conversation isolation, and — with `E2E_MOCK_AI=1` — the full
  question → provider → persisted answer → feedback → usage-accounting flow
  against a local protocol-compatible mock provider
  (`tests/e2e/mock-ai-provider.mjs`) that verifies the safety prompt and the
  DATA block are actually sent.

Run: `npx vitest run` · `E2E_WITH_DB=1 E2E_PROD=1 npx playwright test`
· `E2E_WITH_DB=1 E2E_PROD=1 E2E_MOCK_AI=1 npx playwright test ai-journal`
(the mock pass needs no external credentials).
