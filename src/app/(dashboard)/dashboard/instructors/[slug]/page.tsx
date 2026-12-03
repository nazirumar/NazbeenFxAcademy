import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { db } from "@/lib/db";
import { getPublicInstructorProfile } from "@/modules/instructors/applications";
import { listPublicFeedback } from "@/modules/mentorship/workspace";

interface PublicProfilePageProps {
  params: Promise<{ slug: string }>;
}

export default async function PublicInstructorProfilePage({ params }: PublicProfilePageProps) {
  const { slug } = await params;
  const result = await getPublicInstructorProfile(slug);
  if (!result.ok) {
    return <div className="p-8 text-sm text-muted-foreground">This instructor profile is not published.</div>;
  }
  const profile = result.data;
  const publicFeedback = await listPublicFeedbackBySlug(slug);
  return (
    <div className="space-y-6">
      <PageHeader
        title={profile.displayName}
        description={profile.headline ?? "Forex educator"}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Instructors", href: "/dashboard/instructors" }, { label: profile.displayName }]}
      />
      <div className="flex flex-wrap items-center gap-2">
        {profile.verified ? <Badge className="font-normal">Verified by the academy</Badge> : <Badge variant="outline" className="font-normal">Unverified</Badge>}
        {profile.feedbackSummary ? <Badge variant="secondary" className="font-normal">{profile.feedbackSummary.average} / 5 · {profile.feedbackSummary.count} review(s)</Badge> : null}
        <Badge variant="outline" className="font-normal">{profile.contactPreference === "PLATFORM_MESSAGES" ? "Contact via platform messages" : profile.contactPreference === "EXTERNAL_LINK" ? "Contact via linked channels" : "No public contact"}</Badge>
      </div>
      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold">Biography</h2>
        <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{profile.biography}</p>
      </section>
      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Areas of expertise</h2>
          <p className="mt-1 text-sm text-muted-foreground">{profile.expertise.join(" · ") || "—"}</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Teaching subjects</h2>
          <p className="mt-1 text-sm text-muted-foreground">{profile.teachingSubjects.join(" · ") || "—"}</p>
        </section>
        {profile.qualifications.length > 0 ? (
          <section className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold">Approved qualifications</h2>
            <p className="mt-1 text-sm text-muted-foreground">{profile.qualifications.join(" · ")}</p>
          </section>
        ) : null}
        {profile.certifications.length > 0 ? (
          <section className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold">Certifications on record</h2>
            <p className="mt-1 text-sm text-muted-foreground">{profile.certifications.join(" · ")}</p>
          </section>
        ) : null}
      </div>
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Courses</h2>
        {profile.courses.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">No published courses yet.</p> : (
          <ul className="mt-2 space-y-1.5 text-sm">
            {profile.courses.map((course) => (
              <li key={course.id}><Link href={`/academy/${course.slug}`} className="text-primary underline-offset-4 hover:underline">{course.title}</Link></li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Student feedback (moderated, anonymous)</h2>
        {publicFeedback.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">No published feedback yet.</p> : (
          <ul className="mt-2 space-y-2">
            {publicFeedback.map((row, index) => (
              <li key={index} className="rounded-lg border border-border bg-secondary/40 p-3 text-sm">
                <p className="text-xs text-muted-foreground">clarity {row.clarity} · helpful {row.helpfulness} · organization {row.organization} · responsiveness {row.responsiveness}</p>
                <p className="mt-1">{row.comment}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-muted-foreground">
        Verification reflects the academy&apos;s completed review of the submitted profile. It is not a claim of licensure, certification or trading performance.
      </p>
    </div>
  );
}

async function listPublicFeedbackBySlug(slug: string) {
  const profile = await db.instructorProfile.findUnique({ where: { slug }, select: { userId: true } });
  if (!profile) return [];
  const { listPublicFeedback } = await import("@/modules/mentorship/workspace");
  return listPublicFeedback(profile.userId);
}
