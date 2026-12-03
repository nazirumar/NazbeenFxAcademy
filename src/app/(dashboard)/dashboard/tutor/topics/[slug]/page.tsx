import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BookOpen, GraduationCap, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getTopic } from "@/modules/tutor/data";
import { db } from "@/lib/db";
import type { TopicSeed } from "@/config/tutor-topics";

/** Topic detail — objectives, related topics, related published lessons. */
export default async function TutorTopicPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireAuthenticatedUser("/dashboard/tutor/topics");
  const { slug } = await params;
  const topic = await getTopic(slug);
  if (!topic) notFound();

  const objectives = (topic.objectives as string[]) ?? [];
  const relatedSlugs = ((topic.relatedTopicSlugs as string[]) ?? []) as TopicSeed["relatedTopicSlugs"];
  const relatedTopics = relatedSlugs.length > 0
    ? await db.tutorTopic.findMany({ where: { slug: { in: relatedSlugs } }, select: { slug: true, title: true } })
    : [];
  const lessonLinks = ((topic.lessonLinks as { lessonSlug: string; lessonTitle: string }[]) ?? []);
  const user = await requireAuthenticatedUser("/dashboard/tutor/topics");
  const entitled = await canAccessAiJournal(user);

  return (
    <div className="space-y-6">
      <PageHeader
        title={topic.title}
        description={topic.description}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor", href: "/dashboard/tutor" }, { label: "Topics", href: "/dashboard/tutor/topics" }, { label: topic.title }]}
      />
      <TutorNav />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{topic.category.replace(/_/g, " ").toLowerCase()}</Badge>
        <Badge variant="secondary">{topic.difficulty.toLowerCase()}</Badge>
      </div>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Learning objectives</h2>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
            {objectives.map((objective) => <li key={objective}>{objective}</li>)}
          </ul>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        {relatedTopics.length > 0 ? (
          <Card>
            <CardContent className="p-6">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><BookOpen className="size-4" aria-hidden="true" /> Related topics</h2>
              <ul className="mt-3 space-y-2">
                {relatedTopics.map((related) => (
                  <li key={related.slug}>
                    <Link href={`/dashboard/tutor/topics/${related.slug}`} className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
                      {related.title} <ArrowRight className="size-3" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}
        {lessonLinks.length > 0 ? (
          <Card>
            <CardContent className="p-6">
              <h2 className="text-sm font-semibold text-foreground">Related academy lessons</h2>
              <ul className="mt-3 space-y-2">
                {lessonLinks.map((link) => (
                  <li key={link.lessonSlug}>
                    <Link href={`/learn/${link.lessonSlug}`} className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
                      {link.lessonTitle} <ArrowRight className="size-3" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><Sparkles className="size-4 text-primary" aria-hidden="true" /> Learn with the tutor</h2>
          <p className="mt-1 text-xs text-muted-foreground">Open a tutor conversation in Quiz-me or Ask-me mode, or generate practice material for this topic.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button asChild size="sm" disabled={!entitled} title={entitled ? undefined : "Pro plan"}>
              <Link href={`/dashboard/tutor/quiz?topic=${topic.slug}`}>Generate a practice quiz</Link>
            </Button>
            <Button asChild size="sm" variant="outline" disabled={!entitled} title={entitled ? undefined : "Pro plan"}>
              <Link href={`/dashboard/tutor/flashcards?topic=${topic.slug}`}>Generate flashcards</Link>
            </Button>
            <Button asChild size="sm" variant="outline" disabled={!entitled} title={entitled ? undefined : "Pro plan"}>
              <Link href="/dashboard/tutor/chat">Ask the tutor</Link>
            </Button>
          </div>
          {!entitled ? (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><GraduationCap className="size-3.5" aria-hidden="true" /> AI generation is a Pro feature — your topic library stays free.</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
