import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { ResourceArticle } from "@/config/resources-data";
import { RESOURCE_IMAGES } from "@/config/visual-assets";

export function ResourceCard({ article }: { article: ResourceArticle }) {
  const image = RESOURCE_IMAGES[article.slug];

  return (
    <Card className="group bg-card transition-colors hover:border-primary/40">
      <CardContent className="flex h-full flex-col gap-3 p-6">
        {image ? (
          <div className="relative aspect-[16/10] overflow-hidden rounded-lg border border-border">
            <Image
              src={image}
              alt="Abstract educational illustration — not market data or a performance claim"
              fill
              sizes="(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 30vw"
              className="object-cover"
            />
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <Badge variant="secondary">{article.category}</Badge>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="size-3.5" aria-hidden="true" />
            {article.readingMinutes} min read
          </span>
        </div>
        <h3 className="text-base font-semibold text-foreground">
          <Link
            href={`/resources/${article.slug}`}
            className="transition-colors hover:text-primary focus-visible:outline-2"
          >
            {article.title}
          </Link>
        </h3>
        <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
          {article.description}
        </p>
        <span className="mt-auto inline-flex items-center gap-1 pt-1 text-sm font-medium text-primary">
          Read article
          <ArrowRight
            className="size-3.5 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </CardContent>
    </Card>
  );
}
