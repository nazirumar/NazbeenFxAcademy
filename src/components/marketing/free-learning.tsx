import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ResourceCard } from "@/components/marketing/resource-card";
import { SectionHeading } from "@/components/marketing/section-heading";
import { Button } from "@/components/ui/button";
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
            <ResourceCard key={article.slug} article={article} />
          ))}
        </div>
      </div>
    </section>
  );
}
