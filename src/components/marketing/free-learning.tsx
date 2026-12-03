import Link from "next/link";
import { ArrowRight, BookOpen, Clock } from "lucide-react";
import { SectionHeading } from "@/components/marketing/section-heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RESOURCES } from "@/config/resources-data";

export function FreeLearningSection() {
  const featured = RESOURCES.slice(0, 3);

  return (
    <section id="free-learning" className="scroll-mt-20 border-t border-border">
      <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            align="start"
            eyebrow="Free learning"
            title="Start learning today, for free"
            description="The resource library is open to everyone — original educational articles on the basics, structure, liquidity and risk. No account required to read."
          />
          <Button variant="ghost" asChild>
            <Link href="/resources">
              Explore free resources
              <ArrowRight data-icon="inline-end" className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {featured.map((article) => (
            <Card key={article.slug} className="bg-card">
              <CardContent className="flex h-full flex-col gap-3 p-6">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
                    <BookOpen className="size-4.5" aria-hidden="true" />
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Clock className="size-3.5" aria-hidden="true" />
                    {article.readingMinutes} min read
                  </span>
                </div>
                <h3 className="text-base font-semibold text-foreground">
                  <Link
                    href={`/resources/${article.slug}`}
                    className="transition-colors hover:text-primary"
                  >
                    {article.title}
                  </Link>
                </h3>
                <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                  {article.description}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
