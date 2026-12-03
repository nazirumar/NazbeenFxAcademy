# Admin permissions reference

Hierarchy: STUDENT < MEMBER < MENTOR < INSTRUCTOR < MODERATOR < ADMIN < SUPER_ADMIN. SUPER_ADMIN passes every check implicitly. Permission keys (exact strings in `PERMISSIONS`, `src/modules/auth/roles.ts`):

| Key | Roles | Gates |
|---|---|---|
| platform:access / platform:settings | ADMIN+ | Admin shell, read-only runtime config, settings/flag read |
| students:manage | MODERATOR+ | User status changes (suspend/ban/reactivate) |
| users:promote | SUPER_ADMIN | Role changes; deciding approval requests |
| users:suspend | ADMIN+ | Suspension/ban operations (Phase 14 alias of students:manage) |
| courses:manage, learning-paths:manage, live:manage | INSTRUCTOR+ | Content authoring surfaces |
| content:review | ADMIN+ | Claim/decide course governance reviews |
| community:moderate | MODERATOR+ | Report queue, moderation actions |
| instructors:manage, mentorship:manage, compensation:manage | ADMIN+ | Phase 13 consoles |
| payments:read | ADMIN+ | Payment lists/detail |
| payments:operations, refunds:manage | ADMIN+ | Financial operations views |
| security:view | ADMIN+ | Security event ledger + review/escalate |
| audit-logs:read | ADMIN+ | Audit explorer |
| audit:export | SUPER_ADMIN | Audit log export generation/download |
| settings:manage | SUPER_ADMIN | Platform setting edits |
| flags:manage | SUPER_ADMIN | Feature flag edits |
| reports:export | ADMIN+ | Report exports (except audit) |
| notifications:admin | ADMIN+ | History, announcements |
| health:view | ADMIN+ | Operational health |

Hard rules (enforced in services, tested): an admin can never grant permissions they do not hold; role changes require `users:promote`; the last active SUPER_ADMIN cannot be demoted/suspended/banned; SUPER_ADMIN grants require a two-person approval request (requester ≠ approver); every privileged change is written to the append-only audit log.
