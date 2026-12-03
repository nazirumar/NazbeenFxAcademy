# Admin operations guide

**Overview** (`/admin/overview`): pick 7/30/90-day ranges. Financial block separates successful, pending (never revenue), failed, refunded and net-collected amounts; net = SUCCESS − processed refunds. Warnings surface failed webhooks, pending refunds, unreviewed security events, pending instructor applications and open reports. Comparisons appear only when prior-period data exists.

**Users** (`/admin/users`, detail `/[id]`): search + status/role filters; detail page shows enrollment/progress summaries, study time, subscription status (no payment details), management forms (status = students:manage; role = users:promote), internal notes (ADMIN+, audited), activity timeline.

**Roles** (`/admin/roles`): full permission matrix; approval requests for SUPER_ADMIN grants — requester cannot self-approve; an approving admin executes the grant; both steps audited.

**Content governance** (`/admin/content`, `/admin/content/review`): courses in DRAFT/IN_REVIEW form the queue. Claim → preview → approve (publishes; audited) / request changes (returns to DRAFT; comments required) / reject (comments required). Publication history lists governance audit entries. Course quality (`/admin/courses/quality`) lists structural gaps only.

**Financial operations**: payments (`/admin/payments/operations`) — reference lookup shows the provider-verified record, timeline (created / confirmed / refunds) and correlated webhook events; subscriptions (`/admin/subscriptions/operations`) — status counts + plan-amount aggregate (labelled, not revenue); webhooks (`/admin/webhooks/operations`) — status/attempts/error summaries without payloads. There is no manual status override anywhere; state changes only flow from signed webhooks (payloadHash idempotency).

**Audit** (`/admin/audit-logs`): filters (action, actor, outcome, date range), outcome/reason columns. Append-only.

**Security** (`/admin/security`): event ledger (login failures, reset/verify events, role-change alerts, rate limits) with review/notes/escalate.

**Notifications** (`/admin/notifications`): history + announcements with recipient estimate, confirmation, 10-minute rate limit; email state is always truthful.

**Settings & flags** (`/admin/settings`, `/admin/feature-flags`): six safe settings (display name, support contact, default timezone/currency, registration open, maintenance notice); flags evaluate server-side only; enabling a flag needs CONFIRM; both audited.

**Health** (`/admin/system/health`): five-state model, real probes with timeouts, no secrets.

**Reports** (`/admin/reports`): eight CSV/JSON exports with redaction + formula-injection protection; generation and downloads audited; audit exports are SUPER_ADMIN-only.
