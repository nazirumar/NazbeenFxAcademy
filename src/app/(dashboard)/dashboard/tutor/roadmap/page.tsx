import Link from "next/link";
import { Route, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";
import { TutorGate } from "@/components/tutor/tutor-gate";
import { RecommendationActions } from "@/components/tutor/recommendation-actions";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { listRecommendations } from "@/modules/tutor/data";

/** Personalized roadmap — deterministic recommendations from real progress. */
export default async function TutorRoadmapPage() {
  const user = await requireAuthenticatedUser("/dashboard/tutor/roadmap");
  if (!(await canAccessAiJournal(user))) {
    return <TutorGate crumb="Roadmap" />;
  }
  const recommendations = await listRecommendations(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning roadmap"
        description="Recommendations are computed from your real enrollments, lesson progress, practice scores and card boxes. A low score suggests review — it never proves you lack a topic. You accept, dismiss or complete each one."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor", href: "/dashboard/tutor" }, { label: "Roadmap" }]}
      />
      <TutorNav />

      <div className="flex flex-wrap items-center gap-3">
        <RecommendationActions />
        <span className="text-xs text-muted-foreground">Recommendations respect course access and prerequisites.</span>
      </div>

      {recommendations.length === 0 ? (
        <EmptyState
          icon={Route}
          title="No open recommendations"
          description="Generate recommendations to derive next steps from your recorded progress — enrollments, lesson completion, practice attempts and flashcard boxes."
        />
      ) : (
        <div className="space-y-4">
          {recommendations.map((recommendation) => {
            const target = (recommendation.targetRef ?? {}) as { topicSlug?: string; lessonId?: string; quizId?: string; courseSlug?: string | null };
            return (
              <Card key={recommendation.id}>
                <CardContent className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold text-foreground">{recommendation.title}</h2>
                        <Badge variant="secondary">{recommendation.kind.replace(/_/g, " ").toLowerCase()}</Badge>
                      </div>
                      <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">{recommendation.description}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <RecommendationActions recommendationId={recommendation.id} />
                    {target.topicSlug ? (
                      <Button asChild size="sm" variant="outline"><Link href={`/dashboard/tutor/topics/${target.topicSlug}`}>Open topic</Link></Button>
                    ) : null}
                    {target.courseSlug ? (
                      <Button asChild size="sm" variant="outline"><Link href={`/learn/${target.courseSlug}`}>Open course</Link></Button>
                    ) : null}
                    {target.lessonId ? (
                      <Button asChild size="sm" variant="outline"><Link href="/dashboard">Locate lesson</Link></Button>
                    ) : null}
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Sparkles className="size-3" aria-hidden="true" /> Evidence: {Object.entries((recommendation.evidence ?? {}) as Record<string, unknown>).map(([key, value]) => `${key}: ${String(value)}`).join(" · ")}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
