import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";

/** Learning engine documentation + operational notes. */
export default async function AdminLearningSettingsPage() {
  await requireMinimumRole("ADMIN", "/admin/learning");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning engine settings"
        description="How the engine computes progress, mastery, XP and streaks. Rules are code-reviewed and tested — they are not admin-editable as arbitrary logic."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Learning" }, { label: "Settings" }]}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Progress calculation</h2>
          <p className="mt-1 text-muted-foreground">Course progress = completed required lessons / total required lessons (Phase 04 engine). Path progress = completed required items / all required items across stages, computed from CourseEnrollment, LessonProgress, passed QuizAttempt and qualifying StudySession time. No cached per-item rows exist to drift.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Skill mastery</h2>
          <p className="mt-1 text-muted-foreground">Evidence ladder: lessons → PRACTISING; passed related quizzes at the threshold → DEVELOPING; repeat evidence (and instructor verification where configured) → DEMONSTRATED. Watching lessons alone never grants mastery.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">XP integrity</h2>
          <p className="mt-1 text-muted-foreground">Append-only ledger with unique idempotency keys (event:source:user). Corrections are compensating REVERSAL rows referencing the original; history is never edited or deleted. Adjustments require a reason and an admin role, and are audited.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Streaks</h2>
          <p className="mt-1 text-muted-foreground">Qualifying day = completed lesson, passed quiz, or ≥15 min server-verified study time, bucketed by the the student&apos;s profile timezone via Intl (DST-safe). Cached in StudentStreak and recalculated deterministically from source events.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Seeding</h2>
          <p className="mt-1 text-muted-foreground">Skill framework, initial achievements and default XP rules are installed by <code className="font-mono">npx tsx prisma/seed-learning.ts</code> (idempotent — creates only missing rows).</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Entitlements</h2>
          <p className="mt-1 text-muted-foreground">Path items resolve access through the Phase 05 entitlement engine and Phase 04 course access resolvers at render and completion time. The roadmap never unlocks premium content; progress records persist when memberships lapse.</p>
        </section>
      </div>
    </div>
  );
}
