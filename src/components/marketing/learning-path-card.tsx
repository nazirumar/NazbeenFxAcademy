import Link from "next/link";
import { ArrowRight, Route } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { LearningPath } from "@/config/academy-data";

export function LearningPathCard({ path }: { path: LearningPath }) {
  return (
    <Card className="bg-card transition-colors hover:border-primary/40">
      <CardContent className="flex h-full flex-col gap-3 p-6">
        <div className="flex items-start justify-between gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <Route className="size-4.5" aria-hidden="true" />
          </span>
          <div className="flex flex-wrap justify-end gap-2">
            <Badge variant="secondary">{path.difficulty}</Badge>
            <Badge variant="outline">
              {path.courseCount} {path.courseCount === 1 ? "course" : "courses"}
            </Badge>
          </div>
        </div>
        <h3 className="text-base font-semibold text-foreground">{path.title}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{path.description}</p>
        <Link
          href={`/academy?category=${encodeURIComponent(path.title.replace(" Essentials", " Management"))}`}
          className="mt-auto inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Explore path
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </CardContent>
    </Card>
  );
}
