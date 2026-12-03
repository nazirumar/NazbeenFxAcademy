# Trading tools (Phase 06) — calculators, session clock, economic calendar

Five tools under `/tools/*`. All calculation logic lives in **pure, unit-tested
engines** (`src/modules/tools/`); React components only collect inputs and
render results. No market data feeds, no trading, no signals — the tools are
educational estimators, and everything they cannot know (live prices, exchange
rates, broker specs) is either labeled a reference assumption or supplied by
you.

## Calculation engines

| Engine | File | Core formula |
| --- | --- | --- |
| Position size | `src/modules/tools/position-size.ts` | `lots = riskAmount ÷ (stopPips × pipValuePerLotAccount)`, floored to 0.01 lots (with float-epsilon so exact values don't round down one tick) |
| Pip & lot value | `src/modules/tools/pip-calculator.ts` | `pipValuePerLot(quote) = contractSize × pipSize`; account value = quote value × your supplied rate; signed P/L = signed pip distance × pip value × lots |
| Risk/reward | `src/modules/tools/risk-reward.ts` | BUY: risk = entry − stop, reward = target − entry; SELL mirrored. `ratio = reward ÷ risk`; break-even win rate = `risk ÷ (risk + reward) × 100` (before costs) |
| Sessions | `src/modules/tools/forex-sessions.ts` | Wall-clock windows per session derived through IANA timezones via `Intl`; DST-correct by construction |
| Economic calendar | `src/modules/tools/economic-calendar.ts` | Provider adapter (Finnhub) + 60-minute cache with stale-while-error |

All engines return either `{ ok: true, result }` or `{ ok: false, error }` —
no exceptions cross the UI boundary, and every error message is written for
students, not stack traces.

## Instrument specification assumptions

`src/modules/tools/instruments.ts` is the single registry. **These are
reference conventions, not broker specifications** — brokers vary and every
UI using the registry says so:

- Standard FX (EURUSD, GBPUSD, AUDUSD, NZDUSD, USDCHF, USDCAD): 100,000-unit
  contract, pip 0.0001, tick 0.00001, precision 5.
- JPY-quoted (USDJPY): 100,000-unit contract, **pip 0.01** (JPY quotes use
  fewer decimals), tick 0.001, precision 3.
- Metals (XAUUSD): 100 oz contract, **pip 0.10**, tick 0.01, precision 2.
- `CUSTOM`: requires an explicit contract size **and** pip size; tick defaults
  to pip ÷ 10 and everything is labeled user-supplied.

Every spec carries an educational `note`, and overrides (contract size, pip
size, tick size, pip-value override) always win over registry values.

**Pip vs point vs tick** are distinct in the output: the pip is the reference
movement, the tick is the smallest tradable increment, and the result reports
`ticksPerPip` so the relationship is explicit.

## Currency conversion assumptions

The app **never invents exchange rates**. When the instrument's quote currency
differs from the account currency, the calculation fails with an honest error
until you supply the rate (e.g. `1 USD = 1500 NGN`). The result and its
assumptions always echo the exact rate you used. Pip-value overrides (per
standard lot, in account currency) bypass conversion entirely — useful when
your broker publishes pip values directly.

Money handling: display rounding uses standard decimals; stored amounts in the
platform's payment system remain integer minor units (Phase 05) — these tools
are calculators and never touch stored financial records.

## Forex session clock

- Sessions (reference hours, **local wall time, Mon–Fri** in the session's own
  tz): Sydney 07:00–16:00, Tokyo 09:00–18:00, London 08:00–17:00,
  New York 08:00–17:00.
- Timezones are IANA identifiers (`Australia/Sydney`, `Asia/Tokyo`,
  `Europe/London`, `America/New_York`) resolved through the platform `Intl`
  API — **no fixed UTC offsets anywhere**, so daylight-saving transitions are
  handled by construction. Window resolution is anchored to the session's
  local calendar date (which is what makes weekend windows land on the right
  local weekdays — e.g. Sydney's Monday morning is Sunday evening UTC).
- The UI recomputes every 15 seconds (interval cleaned up on unmount), shows
  open/closed state, countdowns, overlaps in your timezone, and carries the
  honest disclaimer: hours vary around **public holidays, DST dates and
  broker schedules** — this is not a live market-status feed.

## Economic calendar (Finnhub)

Provider verified against Finnhub's official documentation (2026-12):
`GET https://finnhub.io/api/v1/calendar/economic?from=YYYY-MM-DD&to=YYYY-MM-DD`
with the `X-Finnhub-Token` header; response `{ economicCalendar: [...] }` with
`country`, `event`, `impact` (1 low / 2 medium / 3 high), `datetime`,
`estimateValue`, `prevValue`, `actualValue`. The adapter:

- normalizes and **sanitizes** every field (markup stripped, numbers coerced,
  missing fields stay missing — nothing invented),
- caches per date-range for **60 minutes** (provider free-tier terms) with
  **stale-while-error** (a provider failure serves the last good payload
  flagged `stale`),
- treats 429 as `rate_limited` and other failures as generic provider errors
  (no internals leaked),
- is swappable: implement `EconomicCalendarProvider` (`id`, `isConfigured`,
  `fetchEvents`) and return it from `getCalendarProvider()` — UI and routes
  never learn the provider's name.

Configuration: set `FINNHUB_API_KEY="…"` in `.env` (server-side only). Without
it, `/tools/economic-calendar` shows a truthful "not connected" state and
invents nothing. Filters (date range, currency, impact, search) run against
the cached window; times render in the timezone you pick.

**Adding another provider:** create a class implementing
`EconomicCalendarProvider` in `src/modules/tools/`, map its raw payload into
`NormalizedCalendarEvent` (reuse the sanitizers), switch the factory, and keep
its key in a server-side env var. No UI changes needed.

**Adding a new instrument:** add an entry to `INSTRUMENT_SPECS` (symbol,
category, base/quote currency, contract size, pip/tick size, precision, note)
— or leave it to users via the CUSTOM path with explicit specs. Tests in
`tests/unit/tools.test.ts` show the expected conventions.

## Saved presets

Authenticated users can save calculator inputs as presets
(`SavedCalculatorPreset` model): create/list/load/update/delete via
`/api/tools/presets[/:id]`. Ownership is enforced on every operation — another
user's preset id is indistinguishable from a missing one (404, no oracle).
Settings are validated against the calculator's own zod schema; no passwords,
API keys or payment data are ever accepted in presets. Anonymous API calls are
rejected (401); mutations are rate-limited.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `FINNHUB_API_KEY` | Server-side economic calendar provider key. Absent ⇒ honest unavailable state. Never exposed to the browser. |

## Tests

- `tests/unit/tools.test.ts` — 30 tests: instrument registry, position-size
  matrix (EURUSD/USD, EURUSD/NGN with rate, USDJPY, BUY/SELL sides, fixed vs
  percent risk, float-floor regression, contract overrides, budget-too-small),
  pip calculator (standard/JPY/gold/override/missing rate), risk/reward
  (1:2, 1:3, lot↔risk solving, wrong-side rejection, no-profitability-guarantee
  label), conversion helper.
- `tests/unit/tools-sessions-calendar.test.ts` — 30 tests: Intl-derived DST
  offsets (London BST, NY EDT/EST incl. the 2026-11-01 fallback, Sydney
  AEDT/AEST, Tokyo constant), weekday windows, weekend rollover to
  Monday-in-local-tz, countdowns, overlaps (London∩NY 240 min), calendar
  provider (not-configured, documented shape, sanitization, impact mapping,
  cache dedupe, stale-while-error, rate limit, malformed payload), filters.
- `tests/e2e/tools.spec.ts` — pages render, calculators compute (EURUSD 0.10
  lots), wrong-side + missing-rate errors, gold conventions, session clock
  disclaimers, calendar not-configured state, preset save/load/delete, preset
  authentication, strict cross-user isolation (404 on foreign ids), 401 for
  anonymous API access.

Run: `npx vitest run` (unit) · `E2E_WITH_DB=1 npx playwright test tools`
(E2E, needs the dev/prod server via the Playwright webServer config).
