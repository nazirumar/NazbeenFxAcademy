import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";

export const metadata = { title: "Instructor settings — Admin" };

export default async function AdminInstructorSettingsPage() {
  await requireMinimumRole("ADMIN", "/admin/instructors/settings");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Instructor system settings"
        description="Rules are code-reviewed and tested — not admin-editable as arbitrary logic."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Instructors", href: "/admin/instructors" }, { label: "Settings" }]}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Verification policy</h2>
          <p className="mt-1 text-muted-foreground">The verified badge is granted only by an authorized administrator with a written note, and only through /admin/instructors. Self-verification and applicant decisions are denied and audited. The badge never claims licensing or certification beyond the admin&apos;s recorded note.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Profile privacy</h2>
          <p className="mt-1 text-muted-foreground">Public profiles never expose personal email, phone, address, identity documents or internal review notes. Links and contact preference are the only contact surfaces.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Assignment permissions</h2>
          <p className="mt-1 text-muted-foreground">Ten scoped permission keys per course assignment (VIEW_COURSE … MANAGE_COURSE_LIVE_SESSIONS), role defaults for LEAD/SUPPORTING, and a full history of who assigned what.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Student privacy</h2>
          <p className="mt-1 text-muted-foreground">Instructors only see students in their assigned courses, and only course-learning data. Journals, AI conversations, broker credentials and payment records are structurally excluded from every instructor query.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Compensation scope</h2>
          <p className="mt-1 text-muted-foreground">Agreements and calculation records are restricted to financial administrators (compensation:manage). No payouts are executed in this phase; records derive only from verified payment rows, with refunds and chargebacks as negative records.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Feedback moderation</h2>
          <p className="mt-1 text-muted-foreground">Student feedback starts PENDING and is published only after APPROVED moderation. Removal requires a note and is audited. One submission per experience; identity is never shown publicly.</p>
        </section>
      </div>
    </div>
  );
}
