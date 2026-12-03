import Link from "next/link";
import { BookOpen, BrainCircuit, GraduationCap, Layers, Route } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { getTutorPreferences, listTutorConversations, listTopics, listRecommendations, listPracticeQuizzes } from "@/modules/tutor/data";

/** Tutor overview — truthful status, usage, learning entry points. */
export default async function TutorPage() {
  const user = await requireAuthenticatedUser("/dashboard/tutor");
  const entitled = await canAccessAiJournal(user);
  const provider = getProviderStatus();
  const [conversations, topics, recommendations, quizzes, preferences] = await Promise.all([
    entitled ? listTutorConversations(user.id) : Promise.resolve([]),
    listTopics(),
    entitled ? listRecommendations(user.id) : Promise.resolve([]),
    entitled ? listPracticeQuizzes(user.id) : Promise.resolve([]),
    getTutorPreferences(user.id),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Forex Tutor"
        description={`Learn the market. Master your process. Teaching level: ${preferences.level.toLowerCase()} · answers: ${preferences.answerStyle.toLowerCase()} · language: ${preferences.language === "EN" ? "English" : "Hausa (best effort)"}.`}
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor" }]}
      />
      <TutorNav />

      {!entitled ? (
        <EmptyState
          icon={GraduationCap}
          title="The AI tutor is part of the Pro plan"
          description="Browse the topic library below and keep full access to courses and quizzes. AI chat, quiz and flashcard generation, lesson summaries and the personalized roadmap unlock with Pro."
          action={<Button asChild><Link href="/dashboard/billing">Open Billing</Link></Button>}
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><BrainCircuit className="size-4" aria-hidden="true" /> AI provider</p>
            <p className="mt-1 text-lg font-semibold text-foreground">{provider.configured ? `${provider.provider} · ${provider.model}` : "Not configured"}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {provider.configured
                ? "The tutor answers only from the retrieved knowledge base and clearly marks interpretation."
                : "No AI provider configured — the topic library, courses and quizzes keep working; AI answers are never simulated."}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><BookOpen className="size-4" aria-hidden="true" /> Topic library</p>
            <p className="mt-1 text-lg font-semibold text-foreground">{topics.length} topics</p>
            <p className="mt-1 text-xs text-muted-foreground">Foundations, technical analysis, SMC, ICT, CRT, risk and psychology — free to browse.</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Route className="size-4" aria-hidden="true" /> Roadmap</p>
            <p className="mt-1 text-lg font-semibold text-foreground">{recommendations.length} open recommendation(s)</p>
            <p className="mt-1 text-xs text-muted-foreground">Derived from your real progress — never a verdict on your ability.</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-foreground">Recent conversations</h2>
              <Button asChild size="sm" disabled={!entitled || !provider.configured} title={!entitled ? "Pro plan" : !provider.configured ? "No AI provider configured" : undefined}>
                <Link href="/dashboard/tutor/chat">Open tutor chat</Link>
              </Button>
            </div>
            {conversations.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No conversations yet.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {conversations.slice(0, 5).map((conversation) => (
                  <li key={conversation.id}>
                    <Link href={`/dashboard/tutor/chat?c=${conversation.id}`} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                      {conversation.title}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><Layers className="size-4" aria-hidden="true" /> Practice</h2>
              <Button asChild size="sm" variant="outline"><Link href="/dashboard/tutor/quiz">Practice quizzes</Link></Button>
            </div>
            {quizzes.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No practice quizzes yet — generate one from a topic or lesson.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {quizzes.slice(0, 5).map((quiz) => (
                  <li key={quiz.id} className="flex items-center justify-between gap-2 text-sm">
                    <Link href={`/dashboard/tutor/quiz?q=${quiz.id}`} className="min-w-0 truncate font-medium text-primary underline-offset-4 hover:underline">{quiz.title}</Link>
                    <Badge variant="secondary">{quiz.attempts[0] ? `${quiz.attempts[0].scorePercent}%` : "new"}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-muted-foreground">
        The tutor teaches concepts and your curriculum. It never gives trade instructions, never predicts prices, never claims live market access, and treats SMC/ICT/CRT as interpretive frameworks — not guarantees.
      </p>
    </div>
  );
}
