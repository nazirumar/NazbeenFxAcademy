import "server-only";
import { getCurrentUser, isAdmin, type SessionUser } from "@/lib/authorization";
import { hasEntitlement } from "@/modules/billing/entitlements";

export { getCurrentUser };
export type { SessionUser };

/**
 * Analytics & export gate (Phase 07): the Phase 05 pricing configuration
 * places journal analytics and CSV export on the Pro/Mentorship plans. The
 * check is server-side everywhere; administrators (staff) can review any
 * account. Free users see a clear, truthful upgrade restriction.
 */
export async function canAccessAnalytics(user: SessionUser): Promise<boolean> {
  if (isAdmin(user)) return true;
  return hasEntitlement(user.id, "JOURNAL_ANALYTICS");
}

/** AI journal gate: the Phase 05 pricing places AI reviews on Pro/Mentorship. */
export async function canAccessAiJournal(user: SessionUser): Promise<boolean> {
  if (isAdmin(user)) return true;
  return hasEntitlement(user.id, "AI_TUTOR_ACCESS");
}
