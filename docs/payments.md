# Payments, memberships & entitlements (Phase 05)

Membership plans, Paystack checkout, webhook reconciliation and the
entitlement engine. **All money is stored as integer minor units (kobo for
NGN)** — floats never touch storage. Prices come exclusively from server-side
plan records; a browser redirect is never proof of payment.

## Architecture

```
/pricing ──► /checkout/[planSlug] ──► POST /api/billing/checkout
                                        │  creates Payment(PENDING) + unique reference
                                        │  initializes Paystack transaction (server-side)
                                        ▼
                              Paystack hosted page ──► /checkout/[planSlug]/return?reference=
                                        │                  │
        webhook: POST /api/webhooks/paystack               │ verify server-side
        (HMAC-SHA512 raw-body signature, timing-safe)      │ (status + amount + currency + owner)
                                        │                  ▼
                              WebhookEvent persisted first          SUCCESS →
                              → idempotent processing               activateFromPayment():
                                        │                           Subscription ACTIVE + Entitlement rows
                                        ▼
                    Payment/Subscription/Refund state machine (transactional)
```

- `src/modules/billing/paystack.ts` — provider abstraction (Paystack first;
  other providers plug in later). Secret key is server-only; `fetcher` is
  injectable so tests mock the API (never live transactions).
- `src/modules/billing/money.ts` — kobo math, promo windows, interval ↔
  provider interval mapping (`MONTHLY→monthly`, `QUARTERLY→quarterly`,
  `YEARLY→annually`, `ONE_TIME` = no provider plan).
- `src/modules/billing/entitlements.ts` — the ONLY writer of Entitlement
  rows. Feature catalog flags what is implemented; unimplemented features
  never activate. Sources: SUBSCRIPTION, COURSE_PURCHASE, ADMIN_GRANT
  (audited). Paid-through policy keeps cancelled/past-due members' access
  until the end of the paid period.
- `src/modules/billing/service.ts` — checkout init (coupon + gift intent),
  authoritative verification (re-fetches the transaction, checks
  amount/currency/owner, guards double-processing), webhook handling,
  cancellation, refunds, reconciliation.
- `src/modules/billing/coupons.ts` — pure coupon evaluation, usage counters,
  server-side code resolution and idempotent redemption recording.
- `src/modules/billing/fulfillment.ts` — routes a verified payment to either
  subscription activation or gift fulfillment (idempotent on both paths).
- `src/modules/billing/gifts.ts` — gift creation, redemption, expiry and
  recipient/buyer email.

## Webhook security (official method)

- Signature: HMAC-SHA512 of the RAW request body keyed with
  `PAYSTACK_SECRET_KEY`, sent in `x-paystack-signature`; verified with a
  timing-safe comparison. Invalid signatures → 401.
- The event is persisted BEFORE processing; the SHA-256 `payloadHash` is
  unique → duplicate deliveries are recognized and skipped (200 with
  `duplicate: true`). No idempotency header exists in the provider, so this
  is the dedupe point.
- Handled events (documented names): `charge.success`, `charge.failed`,
  `subscription.create`, `subscription.not_renew`, `subscription.disable`,
  `invoice.create`, `invoice.update`, `invoice.payment_failed`,
  `refund.pending`, `refund.processed`, `refund.failed`. Unknown-but-valid
  events are recorded `SKIPPED`.
- `charge.success` is **verify-before-value**: the handler re-calls
  `GET /transaction/verify/:reference` and only grants access after status,
  amount and currency match our pending record. The endpoint returns 200
  quickly (failures are recorded for admin retry at /admin/webhooks).

## Discount coupons

- `Coupon` rows carry a `PERCENT` or `FIXED` discount, an optional plan-slug
  allowlist (empty = every public plan), an optional start/end window, a total
  redemption cap and a per-account cap.
- Checkout resolves the code on the server (`resolveCouponForPlan`) and writes
  the discounted total to `Payment.amountMinor` — plus `discountMinor` and
  `couponId` — **before** provider initialization. Verification's amount and
  currency comparison therefore keeps working unchanged.
- A coupon must leave a positive payable total. Percent codes are limited to
  1–99%; a discount that would reduce a plan to zero is refused because the
  provider cannot charge a zero-amount transaction.
- Usage limits count fulfilled redemptions plus `PENDING` checkouts started in
  the last 30 minutes, reserving a slot without pretending the payment happened.
- `CouponRedemption` has a unique `paymentId`, so the return page and the
  webhook can both record the use idempotently. Refunds do not restore coupon
  usage — the discount was already granted.
- UI/API: `POST /api/billing/coupon-preview` returns the server-calculated
  discount; `/checkout/<slug>?coupon=CODE` prefills it. The browser never
  computes amounts.
- Admin: `/admin/memberships/coupons` creates and deactivates codes (audited).
- The annual plan is a separate `YEARLY` `MembershipPlan` row (`pro-yearly`,
  seeded by `prisma/seed-plans.ts`). `/pricing` derives the savings line only
  against a monthly plan with the identical feature set and currency.

## Gift memberships

- A gift purchase goes through the normal checkout with the recipient's email
  in metadata (`giftRecipientEmail`, optional name/message). Once the payment
  is verified a `GiftMembership` is created and the **buyer's access is not
  activated**.
- Codes are server-generated, high-entropy, normalized uppercase and single-use.
  Unclaimed gifts expire after 365 days; the scheduled maintenance job marks
  them `EXPIRED` and the redemption page also expires them opportunistically.
- The recipient redeems at `/gift/<code>` from a signed-in account whose email
  matches the gift address — possession of the code alone is not enough.
  Activation reuses `activateFromPayment`, so the subscription and entitlements
  start at redemption time.
- Email: the recipient gets the redemption link and the buyer gets the code as a
  fallback. Both report an honest `delivered` flag when email transport is off.
- A refunded payment revokes the gift (`REFUNDED`) and the normal payment-linked
  refund path cancels any subscription the gift created.
- Admin: `/admin/memberships/gifts` lists purchases, status and deadlines.

## Paystack setup (test keys, no live transactions)

1. Create a Paystack account; open Settings → API Keys & Webhooks.
2. Copy the **secret key** (`sk_test_…`) into `.env`:
   `PAYSTACK_SECRET_KEY="sk_test_…"`. Optional: `APP_URL="http://localhost:3000"`
   for the callback URL.
3. Register the webhook URL in the dashboard (or via the API):
   `https://<your-domain>/api/webhooks/paystack` and subscribe to the charge,
   subscription, invoice and refund events listed above.
4. Recurring plans need a provider Plan code: creating/updating a plan in
   **Admin → Memberships → Plans** calls `POST /plan` and stores the returned
   code on the plan record (requires the configured key).
5. Test with Paystack test cards on the hosted page; reconcile via
   Admin → Payments → "Re-verify with provider".

Local development without keys: checkout is closed with an honest message on
/pricing and /checkout — nothing is simulated.

## State machines

- Payment: `PENDING → SUCCESS | FAILED | ABANDONED`; `SUCCESS →
  PARTIALLY_REFUNDED → REFUNDED`. Reconciliation can move states both ways
  with an audit entry.
- Subscription: `PENDING → ACTIVE → (CANCELLED | PAST_DUE | EXPIRED |
  SUSPENDED)`. Renewal failures (`invoice.payment_failed`) → `PAST_DUE`
  without cutting paid-for access. `subscription.not_renew` /
  `subscription.disable` → `CANCELLED` with paid-through preserved.
- Refund: `PENDING → PROCESSED | FAILED` (provider-confirmed only; refunds
  revoke payment-linked entitlements and cancel linked subscriptions).
- Gift: `PENDING → PAID → REDEEMED | EXPIRED | REFUNDED`. Only `PAID` gifts
  are redeemable, and redemption is a single atomic claim.

## Instructor earnings statements

Compensation agreements (created under `/admin/mentorship/agreements`) produce
calculation records from verified payments only. Those records feed read-only
monthly statements:

- Instructors open `/instructor/earnings` and see **their own** statement only,
  with per-currency totals (gross, adjustments, net) and a CSV export at
  `/api/instructor/earnings/[YYYY-MM]`. Identity comes from the session; an
  instructor cannot request another instructor's statement.
- Administrators with `compensation:manage` can open
  `/admin/instructors/earnings` for an all-instructor overview and
  `/admin/instructors/earnings/[instructorId]` for a statement, and may pass
  `?instructorId=` to the CSV endpoint.
- Statements are informational: **no payouts are executed, no bank details are
  stored**. Periods are UTC calendar months. Payment-based records are
  attributed to the verified payment date; refund/chargeback/adjustment records
  use their recording date. Amounts in different currencies are never combined.
- Revenue-share records derive from platform-wide membership payments inside the
  agreement window; they are not attributed to individual courses.

## Admin surfaces

`/admin/memberships` (subscriptions + audited entitlement grants),
`/admin/memberships/plans{,/new}` (pricing in ₦, activate/deactivate,
provider sync), `/admin/memberships/coupons` (discount codes),
`/admin/memberships/gifts` (gift purchases), `/admin/payments` + detail
(reconcile, refund), `/admin/subscriptions`,
`/admin/webhooks` (retry eligible failures), `/admin/refunds`, `/admin/revenue`
(verified gross − fees − refunds = net; pending never counted).

## Environment

| Variable | Purpose |
| --- | --- |
| `PAYSTACK_SECRET_KEY` | Server-side API auth + webhook signature verification. Absent ⇒ checkout closed honestly. |
| `APP_URL` | Callback base URL for the provider return. |

Never expose the secret key to the browser; no card data (CVV/numbers) is
ever stored — only reference, amounts, channel, and the last-4/brand the
provider returns on verified charges.
