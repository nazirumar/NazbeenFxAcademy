"use client";

import { useMemo, useState } from "react";
import { Search, SearchX } from "lucide-react";
import { ResourceCard } from "@/components/marketing/resource-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  filterResources,
  type ResourceArticle,
  type ResourceCategory,
} from "@/config/resources-data";
import { cn } from "@/lib/utils";

/**
 * Client filter island for the resource library: search input + category
 * chips. Filtering is a pure function from the data module.
 */
export function ResourceLibrary({
  articles,
  categories,
}: {
  articles: readonly ResourceArticle[];
  categories: readonly ResourceCategory[];
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ResourceCategory | "all">("all");

  const filtered = useMemo(
    () => filterResources(articles, { query, category }),
    [articles, query, category],
  );

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search articles…"
            aria-label="Search articles"
            className="pl-8"
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          {(["all", ...categories] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              aria-pressed={category === item}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                category === item
                  ? "border-primary/40 bg-primary/12 text-primary"
                  : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {item === "all" ? "All topics" : item}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="text-xs text-muted-foreground">
          Showing {filtered.length} of {articles.length} articles
        </p>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No articles match your search"
          description="Try a different keyword or topic filter."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setCategory("all");
              }}
            >
              Reset
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((article) => (
            <ResourceCard key={article.slug} article={article} />
          ))}
        </div>
      )}
    </div>
  );
}
