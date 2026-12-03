import Link from "next/link";
import { BookOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listTopics } from "@/modules/tutor/data";
import { TOPIC_CATEGORIES } from "@/config/tutor-topics";

/** Forex topic library — free to browse (no AI provider needed). */
export default async function TutorTopicsPage() {
  await requireAuthenticatedUser("/dashboard/tutor/topics");
  const topics = await listTopics();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Forex topic library"
        description="A structured curriculum from foundations to CRT. SMC/ICT/CRT entries describe widely-taught interpretive frameworks — the library never presents them as universally accepted financial facts."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor", href: "/dashboard/tutor" }, { label: "Topics" }]}
      />
      <TutorNav />

      {TOPIC_CATEGORIES.map((category) => {
        const categoryTopics = topics.filter((topic) => topic.category === category.key);
        if (categoryTopics.length === 0) return null;
        return (
          <section key={category.key} className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">{category.label}</h2>
              <p className="text-xs text-muted-foreground">{category.blurb}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {categoryTopics.map((topic) => (
                <Link key={topic.id} href={`/dashboard/tutor/topics/${topic.slug}`} className="group">
                  <Card className="h-full transition-colors group-hover:border-primary/40">
                    <CardContent className="h-full p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-foreground group-hover:text-primary">{topic.title}</h3>
                        <Badge variant="secondary">{topic.difficulty.toLowerCase()}</Badge>
                      </div>
                      <p className="mt-1.5 line-clamp-3 text-xs text-muted-foreground">{topic.description}</p>
                      <p className="mt-2 text-[11px] text-muted-foreground">{Array.isArray(topic.objectives) ? topic.objectives.length : 0} learning objective(s)</p>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        );
      })}

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <BookOpen className="size-3.5" aria-hidden="true" /> Each topic links to related topics and, where available, academy lessons.
      </p>
    </div>
  );
}
