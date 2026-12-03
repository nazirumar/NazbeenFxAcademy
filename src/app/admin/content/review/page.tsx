import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { db } from "@/lib/db";
import { claimContentReview, decideContentReview, listContentReviewQueue } from "@/modules/admin/operations";

interface ContentReviewPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

export const metadata = { title: "Content review — Admin" };

export default async function AdminContentReviewPage({ searchParams }: ContentReviewPageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/content/review");
  if (!hasPermission(admin, "content:review")) {
    return <div className="p-8 text-sm text-muted-foreground">content:review permission required.</div>;
  }
  const query = await searchParams;
  const courseId = query.course;

  if (courseId) {
    const course = await db.course.findUnique({
      where: { id: courseId },
      include: {
        _count: { select: { lessons: true } },
        instructors: { include: { user: { select: { email: true } } }, take: 3 },
        contentReviews: { orderBy: { createdAt: "desc" }, take: 5 },
      },
    });
    if (!course) notFound();
    const openReview = course.contentReviews.find((row) => row.status === "UNDER_REVIEW" || row.status === "CHANGES_REQUESTED");
    async function submitDecision(formData: FormData) {
      "use server";
      const admin_ = await requireMinimumRole("ADMIN", "/admin/content/review");
      const { decideContentReview } = await import("@/modules/admin/operations");
      const reviewId = String(formData.get("reviewId") ?? "");
      const decision = String(formData.get("decision") ?? "");
      const comments = String(formData.get("comments") ?? "");
      const result = reviewId
        ? await decideContentReview(admin_, { reviewId, decision: decision as "approve", comments: comments || undefined })
        : null;
      if (!result?.ok) throw new Error(result?.message ?? "No open review to decide.");
    }
    return (
      <div className="space-y-6">
        <PageHeader
          title={`Review: ${course.title}`}
          description={`${course.status.toLowerCase().replaceAll("_", " ")} · ${course._count.lessons} lesson(s) · instructors: ${course.instructors.map((row) => row.user.email).join(", ") || "none"}`}
          crumbs={[{ label: "Admin", href: "/admin" }, { label: "Content", href: "/admin/content" }, { label: "Review" }]}
        />
        <section className="rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="font-semibold">Preview</h2>
          <p className="mt-1 text-muted-foreground">{course.shortDescription}</p>
          <p className="mt-1 text-xs text-muted-foreground">{course.fullDescription.slice(0, 400)}{course.fullDescription.length > 400 ? "…" : ""}</p>
          <p className="mt-2 text-xs text-muted-foreground">Lesson content is never modified by the review workflow — publication state changes are audited.</p>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Review actions</h2>
          {openReview ? (
            <div className="mt-2 space-y-3">
              <Badge variant="secondary" className="font-normal">open review: {openReview.status.toLowerCase().replaceAll("_", " ")}{openReview.reviewerId ? ` · claimed` : " · unclaimed"}</Badge>
              <ClaimReviewControls courseId={course.id} reviewId={openReview.id} claimed={Boolean(openReview.reviewerId)} />
              <form className="grid gap-2" action={submitDecision}>
                <input type="hidden" name="reviewId" value={openReview.id} />
                <div className="space-y-1"><Label htmlFor="cr-comments" className="text-xs">Reviewer comments (required for changes/rejection)</Label>
                  <Input id="cr-comments" name="comments" placeholder="What needs to change and why" />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" name="decision" value="approve" size="sm">Approve & publish</Button>
                  <Button type="submit" name="decision" value="changes_requested" size="sm" variant="outline">Request changes</Button>
                  <Button type="submit" name="decision" value="reject" size="sm" variant="destructive">Reject</Button>
                </div>
              </form>
            </div>
          ) : (
            <div className="mt-2">
              <ClaimReviewControls courseId={course.id} reviewId={null} claimed={false} />
            </div>
          )}
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">Review history</h2>
          {course.contentReviews.length === 0 ? <p className="mt-1 text-xs text-muted-foreground">No reviews yet.</p> : (
            <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
              {course.contentReviews.map((review) => <li key={review.id}>{review.status.toLowerCase().replaceAll("_", " ")} · {new Intl.DateTimeFormat("en", { dateStyle: "short", timeStyle: "short" }).format(review.createdAt)}{review.comments ? ` · ${review.comments.slice(0, 120)}` : ""}</li>)}
            </ul>
          )}
        </section>
        </div>
    );
  }

  const queue = await listContentReviewQueue(admin);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Review queue"
        description="Courses submitted for governance review. Claim a course, preview it, request changes or approve for publication."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Content", href: "/admin/content" }, { label: "Review" }]}
      />
      {queue.ok && queue.data.length > 0 ? (
        <ul className="space-y-2">
          {queue.data.map((row) => (
            <li key={row.courseId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-sm">
              <div>
                <span className="font-medium">{row.courseTitle}</span>
                <span className="text-xs text-muted-foreground"> · {row.status.toLowerCase().replaceAll("_", " ")} · {row.lessons} lesson(s){row.reviewerEmail ? ` · ${row.reviewerEmail}` : ""}</span>
              </div>
              <a href={`/admin/content/review?course=${row.courseId}`} className="text-xs text-primary underline">Open →</a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">The review queue is empty.</p>
      )}
    </div>
  );
}

function ClaimReviewControls({ courseId, reviewId, claimed }: { courseId: string; reviewId: string | null; claimed: boolean }) {
  async function claim() {
    "use server";
    const admin_ = await requireMinimumRole("ADMIN", "/admin/content/review");
    const { claimContentReview } = await import("@/modules/admin/operations");
    await claimContentReview(admin_, courseId);
  }
  return (
    <form action={claim}>
      <Button type="submit" size="sm" variant="outline" disabled={claimed && reviewId !== null}>
        {claimed ? "Claimed (you can decide)" : "Claim review"}
      </Button>
    </form>
  );
}
