import Link from "next/link";
import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";
import { TutorGate } from "@/components/tutor/tutor-gate";
import { SafeMarkdown } from "@/components/ai-journal/safe-markdown";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { listTutorConversations } from "@/modules/tutor/data";
import { db } from "@/lib/db";

/** Tutor history — conversations, summaries with citations and lesson links. */
export default async function TutorHistoryPage() {
  const user = await requireAuthenticatedUser("/dashboard/tutor/history");
  if (!(await canAccessAiJournal(user))) {
    return <TutorGate crumb="History" />;
  }
  const conversations = await listTutorConversations(user.id);
  const summaries = await db.tutorMessage.findMany({
    where: { userId: user.id, kind: "SUMMARY" },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: { conversation: { select: { title: true, lesson: { select: { slug: true, title: true } } } } },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tutor history"
        description="Your conversations and AI-generated lesson summaries — every entry is yours and shows its sources."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor", href: "/dashboard/tutor" }, { label: "History" }]}
      />
      <TutorNav />

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><History className="size-4" aria-hidden="true" /> Conversations ({conversations.length})</h2>
          {conversations.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No conversations yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {conversations.map((conversation) => (
                <li key={conversation.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5">
                  <Link href={`/dashboard/tutor/chat?c=${conversation.id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-primary underline-offset-4 hover:underline">
                    {conversation.title}
                  </Link>
                  <span className="text-xs text-muted-foreground">{conversation.updatedAt.toISOString().slice(0, 10)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Lesson summaries</h2>
          <p className="mt-1 text-xs text-muted-foreground">AI-generated — clearly labelled, grounded in the lesson content, and linked to the original lesson.</p>
          {summaries.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No summaries yet — open a course tutor page and generate one from a lesson.</p>
          ) : (
            <div className="mt-3 space-y-4">
              {summaries.map((summary) => (
                <div key={summary.id} className="rounded-lg border border-border bg-secondary/40 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-foreground">{summary.conversation.title}</p>
                    <Badge variant="secondary">AI-generated</Badge>
                    {summary.conversation.lesson?.slug ? (
                      <Link href={`/learn/${summary.conversation.lesson.slug}`} className="text-xs text-primary underline-offset-4 hover:underline">
                        open lesson: {summary.conversation.lesson.title}
                      </Link>
                    ) : null}
                  </div>
                  <div className="mt-2">
                    <SafeMarkdown content={summary.content.slice(0, 1200)} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
