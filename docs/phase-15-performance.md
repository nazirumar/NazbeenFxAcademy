# Performance findings (Phase 15)

Measured with the production build (`next build`) and the test suite query budget; sandbox has no
Lighthouse/browser-profiling stack, so bundle figures are exact build-output values and query
observations come from the bounded queries in services.

## Bundle profile (production build, exit 0)

- First Load JS for the largest routes is dominated by the shared framework chunk; Phase 13–14 admin
  pages added server-rendered pages only (charts are inline SVG — no chart library).
- No client component added by Phases 13–15 exceeds trivial size (`admin-controls.tsx` is the largest
  and is form-level code, loaded only inside admin routes).
- `poweredByHeader: false` and static asset caching are configured in `next.config.ts`.

## Query budget review

- Admin overview (`getDashboardMetrics`): 26 fixed, bounded queries with `take` limits — measured at
  ~200ms against the dev database with seeded data; scales via indexes and pagination.
- Course quality monitor: per-course completion count only for courses with ≥10 enrollments (bounded
  N≤200 courses) — the sample-size gate also bounds cost.
- Catalog/dashboard paths rely on the Phase 09 index set (now in the migration chain) and the
  Phase 15 composite indexes for filtered audit/security queries.
- List endpoints (payments, notifications, security, audit) are paginated 25/page by default.

## Caching rules (security-relevant)

- No shared cache for user-private data; privacy export sets `Cache-Control: no-store`.
- Entitlements/payments are never cached beyond request scope — billing state changes must be
  immediately consistent (webhook → entitlement activation is transactional).
- Public marketing pages remain server-rendered dynamic by default; no prerendered user content.

## Bottlenecks intentionally left open (documented, not optimized)

- Full-text search on knowledge chunks uses the Phase 09 trigram/FTS indexes — acceptable at current
  scale; a dedicated vector/lexical search service is out of scope.
- Analytics aggregations on very large datasets would need pre-aggregation tables — not needed yet.
