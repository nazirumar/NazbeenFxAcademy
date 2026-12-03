# Privacy & data protection

## Personal data inventory

| Data | Stored where | Protection | Deletion path |
|---|---|---|---|
| Account & profile | `users`, `user_profiles`, `user_preferences` | auth-guarded, admin notes ADMIN-only | account deletion flow |
| Learning records | `course_enrollments`, `lesson_completions`, XP/achievements | owner-scoped queries | cascade with account |
| Trading journal | journal accounts/entries/notes | strict owner-scoping (`userId`) on every query | per-account delete (`deleteAccountAction`, ownership-verified) |
| AI journal conversations | `ai_journal_*` | `getOwnedConversation` guard on every access path | conversation delete actions |
| Payments/subscriptions | `payments`, `subscriptions`, refunds | admin views read-only; no full card data (Paystack holds it — we store references only) | retained (financial records; see retention) |
| Mentorship notes | mentorship program records | program-participant scoping | program removal |
| Community content | threads/posts/reports | sanitized rendering, moderation access | moderation removal / account cascade |
| Uploaded content | none (URL references only) | upload feature not implemented | n/a |

## Data subject rights (implemented)

- **Export**: `GET /api/me/export` returns the requester's own records as JSON (profile, enrollments, certificates, AI conversations, community threads, notifications, subscriptions). Audited (`privacy.data_exported`). Mentorship notes authored by others are excluded pending legal review of disclosure duties.
- **Deletion**: journal accounts support user-initiated deletion with ownership checks; full account deletion cascade exists on `User` relations. Sensitive operational records (audit logs, payments) are retained per financial/security duties — see retention.

## Retention rules

- Audit logs: retained (append-only) for security forensics; they contain actor emails and actions, not content.
- Payment records: retained to satisfy accounting and dispute duties.
- Security events: retained, reviewed via `/admin/security`.

## Nigeria Data Protection Act (NDPA 2023) review status

This section is **engineering documentation, not legal advice**. Areas that REQUIRE qualified legal review before production launch:
1. Lawful basis and consent records for marketing/announcement notifications.
2. Data-subject request handling timelines and identity verification under NDPA.
3. Whether payment/security retention periods satisfy NDPA principles vs accounting duties.
4. Cross-border transfer assessment for provider choices (email, AI, payments).
5. Privacy notice content and children's data considerations for an education platform.
6. DPO appointment / registration duties (NDPC) applicable to the operator's scale.

No automated check in this repository constitutes legal compliance; the implemented export/deletion
mechanisms are technical enablers whose policy parameters need counsel's sign-off.
