import Link from "next/link";
import { CheckCircle2, Circle, Lock, Route } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { PathEnrollButton } from "@/components/learning/learning-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getPathProgress, listPublishedPaths } from "@/modules/learning/paths";
import { db } from "@/lib/db";

interface RoadmapPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/** Roadmap: published path catalog + the stage timeline for the selected path. */
export default async function RoadmapPage({ searchParams }: RoadmapPageProps) {
  const user = await requireAuthenticatedUser("/dashboard/learning/roadmap");
  const query = await searchParams;
  const paths = await listPublishedPaths();
  const selectedId = query.path ?? paths[0]?.id ?? null;

  const view = selectedId ? await getPathProgress(user, selectedId).catch(() => null) : null;
  const enrollment = selectedId
    ? await db.learningPathEnrollment.findUnique({ where: { userId_pathId: { userId: user.id, pathId: selectedId } }, select: { status: true } })
    : null;
  const enrolled = enrollment?.status === "ACTIVE" || enrollment?.status === "COMPLETED";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning roadmap"
        description="Structured, ordered paths. Progress is computed from your completed lessons, passed quizzes and study time — never from merely opening content."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "My Learning", href: "/dashboard/learning" }, { label: "Roadmap" }]}
      />

      {paths.length === 0 ? (
        <EmptyState
          icon={Route}
          title="No published learning paths yet"
          description="When the academy publishes structured roadmaps, they appear here with stages, prerequisites and progress tracking."
        />
      ) : (
        <>
          <nav aria-label="Learning paths" className="flex flex-wrap gap-2">
            {paths.map((path) => (
              <Button asChild key={path.id} size="sm" variant={path.id === selectedId ? "default" : "outline"}>
                <Link href={`/dashboard/learning/roadmap?path=${path.id}`}>{path.title}</Link>
              </Button>
            ))}
          </nav>

          {view?.ok ? (
            <div className="space-y-6">
              <div className="rounded-xl border border-border bg-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{view.data.path.title}</h2>
                    <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{view.data.path.description}</p>
                  </div>
                  <PathEnrollButton pathId={view.data.path.id} enrolled={enrolled} />
                </div>
                <div className="mt-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{enrolled ? "Your progress" : "Preview (enroll to track progress)"}</span>
                    <span className="font-semibold tabular-nums">{view.data.percent}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${view.data.percent}%` }} />
                  </div>
                  {view.data.completed ? (
                    <p className="mt-2 text-sm text-primary">Path completed — congratulations on the consistency.</p>
                  ) : view.data.nextItem ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Recommended next: {view.data.nextItem.href ? (
                        <Link href={view.data.nextItem.href} className="text-primary underline-offset-4 hover:underline">{view.data.nextItem.item.title ?? view.data.nextItem.item.kind.toLowerCase()}</Link>
                      ) : (view.data.nextItem.item.title ?? view.data.nextItem.item.kind.toLowerCase())}
                    </p>
                  ) : null}
                </div>
              </div>

              <ol className="space-y-4" aria-label="Path stages">
                {view.data.stages.map((stage) => (
                  <li key={stage.stage.id} className={`rounded-xl border p-4 ${stage.status === "LOCKED" ? "border-border/60 opacity-70" : "border-border bg-surface"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold">
                        {stage.status === "COMPLETED" ? <CheckCircle2 className="mr-1.5 inline size-4 text-primary" aria-hidden />
                          : stage.status === "LOCKED" ? <Lock className="mr-1.5 inline size-4 text-muted-foreground" aria-hidden />
                          : <Circle className="mr-1.5 inline size-4 text-primary" aria-hidden />}
                        Stage {stage.stage.order + 1}: {stage.stage.title}
                      </h3>
                      <Badge variant={stage.status === "COMPLETED" ? "default" : stage.status === "LOCKED" ? "outline" : "secondary"} className="font-normal">
                        {stage.status === "COMPLETED" ? "Completed" : stage.status === "LOCKED" ? "Locked" : "In progress"}
                      </Badge>
                    </div>
                    {stage.lockedReason ? <p className="mt-1 text-xs text-muted-foreground">{stage.lockedReason}</p> : null}
                    {stage.stage.description ? <p className="mt-1 text-sm text-muted-foreground">{stage.stage.description}</p> : null}
                    <ul className="mt-3 space-y-1.5">
                      {stage.items.map((item) => (
                        <li key={item.item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="inline-flex items-center gap-1.5">
                            {item.complete ? <CheckCircle2 className="size-3.5 text-primary" aria-hidden /> : item.locked ? <Lock className="size-3.5 text-muted-foreground" aria-hidden /> : <Circle className="size-3.5 text-muted-foreground" aria-hidden />}
                            {item.href ? <Link href={item.href} className="hover:text-primary hover:underline">{item.item.title ?? item.item.kind.toLowerCase()}</Link> : <span>{item.item.title ?? item.item.kind.toLowerCase()}</span>}
                            <span className="text-xs text-muted-foreground">{item.item.kind.toLowerCase()}{item.item.isRequired ? "" : " · optional"}</span>
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {item.locked && item.lockedReason ? item.lockedReason : item.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
              <p className="text-xs text-muted-foreground">
                Roadmaps describe an educational sequence — they are not a guarantee of trading competence or profitability. Paid content keeps its normal access rules; the roadmap never unlocks it.
              </p>
            </div>
          ) : (
            <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">Select a learning path to view its roadmap.</p>
          )}
        </>
      )}
    </div>
  );
}
