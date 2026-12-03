import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";

export const metadata = { title: "Instructor settings" };

export default async function InstructorSettingsPage() {
  await requireAuthenticatedUser("/instructor/settings");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Instructor settings"
        description="How your instructor account is scoped."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Settings" }]}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Scope of access</h2>
          <p className="mt-1 text-muted-foreground">You see only students enrolled in courses assigned to you, with the permission set your assignment grants. Pricing, payments, roles and other instructors&apos; assignments are outside your reach by design.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Assessment rules</h2>
          <p className="mt-1 text-muted-foreground">You review short-answer submissions within REVIEW_ASSESSMENTS scope. Completed automated quiz results cannot be altered; corrections require the authorized admin workflow.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Notes & privacy</h2>
          <p className="mt-1 text-muted-foreground">Mentorship notes carry explicit visibility (private, student-visible, admin-only). Every read is enforced server-side and every write is audited with author and timestamps.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Profile & verification</h2>
          <p className="mt-1 text-muted-foreground">Publish or unpublish your public profile from the profile page. The verification badge is granted only by academy administrators after their review — it never implies licensure or guaranteed outcomes.</p>
        </section>
      </div>
    </div>
  );
}
