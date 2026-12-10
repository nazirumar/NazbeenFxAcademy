# Trading Journal & Performance Analytics (Phase 07)

A manual, educational trading journal — record trades yourself, analyze what
actually happened, and improve your process. **No broker connections, no MT5
integration, no automated imports, no live market data, no AI predictions.**
Every number in the journal comes from your own records.

## Routes

| Route | Purpose |
| --- | --- |
| `/dashboard/journal` | Overview — counts, latest trades, honest empty state |
| `/dashboard/journal/trades` | History — server-side filters, sorting, pagination |
| `/dashboard/journal/trades/new` | Manual trade entry |
| `/dashboard/journal/trades/[id]` | Trade detail + screenshots + lifecycle actions |
| `/dashboard/journal/trades/[id]/edit` | Edit (status transitions validated) |
| `/dashboard/journal/analytics` | Performance metrics & charts (**Pro entitlement**) |
| `/dashboard/journal/calendar` | Monthly calendar of realized daily results |
| `/dashboard/journal/strategies` | Strategy & setup management |
| `/dashboard/journal/reviews` | Weekly/monthly reviews with a real period summary |
| `/dashboard/journal/settings` | Accounts, preferences, rules, mistake labels, CSV tools |

All routes require authentication (enforced in the `(dashboard)` layout and
re-checked in every action). Journal basics are free; **analytics and CSV
export/import are gated server-side by the `JOURNAL_ANALYTICS` entitlement**
(Pro/Mentorship per the Phase 05 pricing configuration). Administrators can
review accounts for support purposes.

## Creating journal accounts

Settings → "Create a journal account". An account is a **journal
classification only** — name, optional broker label, DEMO/LIVE, base currency,
initial balance, starting date, notes, archived flag. **No broker passwords,
investor passwords, or API credentials are ever requested or stored.**
Analytics drawdown uses the selected account's initial balance as its starting
equity.

## Recording trades

Only the instrument, prices and status are required; everything else is
optional. Trade statuses: `OPEN` → `CLOSED` / `CANCELLED`, with `CLOSED →
OPEN` and `CANCELLED → OPEN` allowed for corrections. **An exit price never
closes a trade on its own** — a closed trade needs a close time AND an exit
price or a manually entered net result (validated in the zod schema, the
action, and the lifecycle engine). OPEN trades never appear in realized
metrics; CANCELLED trades are excluded from performance entirely.

### Calculation assumptions

- Results are computed by the same engine family as the Phase 06 calculators
  (`src/modules/journal/trade-calculations.ts`): gross P&L = signed price move
  × units in the QUOTE currency, converted with a **user-supplied** quote→account
  rate (never invented). Instrument specs come from the Phase 06 registry
  (JPY pip 0.01, XAUUSD 100 oz / pip 0.10, overrides win).
- **All arithmetic runs through decimal.js**; money is stored as **integer
  minor units (BigInt)** with explicit currency codes, prices as
  `Decimal(18,8)`. JavaScript floats are never used for authoritative amounts.
- A manually entered net/gross result is stored with `pnlMethod:
  MANUAL_ENTRY` and **never overwritten** by the engine; engine-computed
  results are `JOURNAL_CALCULATED`. The method travels with the trade and is
  shown on the detail page.
- Costs (commission, swap, other fees) are entered in account currency minor
  units and deducted from gross to produce net.

### Realized R

`R = net result ÷ planned monetary risk` (4 decimals), only when a positive
planned risk was recorded. Realized risk for reporting = |net| for losers,
planned risk otherwise.

## Analytics metric definitions (all computed from CLOSED trades only)

| Metric | Definition |
| --- | --- |
| Win rate | winning closed ÷ eligible closed × 100 |
| Profit factor | gross profit ÷ \|gross loss\| (∞ when no losses; "No data" with no trades) |
| Expectancy | Σ realized net ÷ eligible closed |
| Average win / loss | per-trade averages over winners / losers |
| Average R | mean R over trades that have planned risk |
| Max drawdown | largest peak-to-trough decline of the realized equity series, chronologically ordered by close time, starting from the account's initial balance (percent relative to the running peak). No deposit/withdrawal events are modelled in this phase. |
| Avg planned / realized risk | averages over trades carrying those values |

**Honest data rules:** metrics that cannot be meaningfully computed render as
"Not enough data" (no closed trades, no losers for average loss, unknown
starting balance for drawdown). Mixed-currency selections show "Not enough
data" for currency-dependent metrics instead of summing incompatible amounts —
filter to one account. Charts (equity curve, daily P&L, R distribution,
instrument/strategy/session breakdowns) are inline SVG generated from actual
records with accessible text summaries.

## Strategies, setups, mistakes

Strategies are user-owned definitions (approach, instruments, sessions,
timeframes, risk rules, entry/exit criteria). Setups include starter
SMC/ICT labels (Liquidity Sweep, MSS, FVG, Order Block, Breaker Block,
Premium/Discount, Displacement, BOS, CRT, Other) seeded once per user and
**fully editable/removable** — a strategy or setup name never implies
profitability. Mistake labels are a personal catalogue (custom labels allowed);
mistake logs snapshot the label so history survives catalogue edits. Discipline
reports (most frequent mistakes, by month, by strategy, discipline trend, rule
adherence for max-trades-per-day and daily-loss-limit) are behavioural
**tracking tools — not medical or psychological diagnoses.** Personal rules
are preferences, never broker-enforced restrictions.

## Reviews

Weekly/monthly reviews store your own reflections; the period summary above
the form is computed from actual journal rows (closed trades, win rate, net,
average R, discipline average, top mistakes) — never generated text.

## Calendar

Realized P&L per LOCAL day in your configured timezone (Journal settings),
attributed to each trade's **close** date. Only CLOSED trades count; empty
days stay empty. Click a day to see that day's closed trades in history.

## Screenshots

PNG/JPEG/WebP only, max 5 MB, validated by declared MIME type AND magic
bytes (misdeclared files and executables are rejected). Files live behind a
pluggable storage adapter (`src/lib/storage.ts`, local-disk driver under
`JOURNAL_UPLOAD_DIR`); images are served ONLY through the ownership-checked
route `/api/journal/attachments/[id]` — private storage paths are never
exposed. Without a configured storage directory the UI shows a truthful
"not configured" message. Users can remove their own attachments.

## CSV export & import (Pro entitlement)

**Export** (`/api/journal/export`): your own trades with account/status/date
filters. Every cell beginning with `=`, `+`, `-`, `@`, TAB or CR is
prefixed with `'` to prevent spreadsheet formula execution.

**Import** (`/api/journal/import`, 5/hour, 512 KB / 500 rows): either the
documented Nazbeen Academy template or a broker/platform export converted in the
browser first. The settings page detects columns by header name (MetaTrader-style
`Open Time / Type / Size / Item / Price / Profit`, cTrader-style
`Entry Time / Trade Type / Volume / Closing Price`, and so on), shows the mapping
for review, and normalizes dates (`YYYY.MM.DD`, `DD/MM/YYYY`, `MM/DD/YYYY` — with
an explicit date-order choice and a visible note when a slash date is ambiguous),
direction wording, instrument categories (derived from the symbol when absent) and
signed commissions/swaps (stored as positive costs; the net result keeps its sign).
An optional "net = Profit + Commission + Swap" switch covers MetaTrader's profit
convention. This is a file converter only — no broker account is connected.

Headers are validated order-independently and every row is validated with the same
schemas as the form. Flow: **preview** → per-row report (invalid rows listed with
errors, never silently dropped; duplicates detected in-file and against the journal
by symbol+direction+open+entry) → **confirm** inserts only valid rows in one
transaction with a full import report. Closed rows without `netResult` are computed
by the same engine as the manual form.

## Privacy & ownership

Every query is scoped by the session user (`findFirst({ where: { id, userId } })`) —
another user's record is indistinguishable from a missing one (404, no IDOR
oracle). Cross-user access is tested explicitly in E2E. Trade deletion removes
screenshots and mistake logs (cascade); deleting an account keeps its trades
(SetNull). No private records cross user boundaries anywhere in the API.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `JOURNAL_UPLOAD_DIR` | Server-side attachment storage directory (required in production for screenshots; development defaults to `.data/journal-uploads`) |

## Tests

- **Unit (66 new, 266 total)**: `journal-calculations.test.ts` (BUY/SELL
  profit & loss, costs, R-multiple, currency handling, JPY/gold specs, missing
  conversion, manual vs calculated, lifecycle transitions), `journal-analytics.test.ts`
  (win rate, profit factor incl. ∞ and no-loss cases, averages, expectancy,
  drawdown, mixed currencies, filters, series), `journal-reports.test.ts`
  (calendar timezone attribution, month grid, mistake reports, rule adherence,
  review summaries, ISO weeks), `journal-csv.test.ts` (injection safety,
  parsing, header validation, row lifecycle consistency, duplicates, caps).
- **E2E (11 new)**: record → computed result on the detail page ($993 net,
  R ≈ 1.986), invalid closed/open forms rejected, server-side filtering with
  honest empty states, MANUAL_ENTRY marking, free-plan analytics restriction +
  API 403, admin metrics, formula-safe export, import preview→confirm→duplicate
  detection, PNG upload + misdeclared-file rejection, cross-user isolation.

Run: `npx vitest run` (unit) · `E2E_WITH_DB=1 E2E_PROD=1 npx playwright test`
(full suites via the Playwright webServer config; set `JOURNAL_UPLOAD_DIR`
for the attachment tests).
