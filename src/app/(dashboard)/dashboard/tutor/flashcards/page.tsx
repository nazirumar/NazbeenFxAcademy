import { TutorGate } from "@/components/tutor/tutor-gate";
import { FlashcardDeck, type FlashcardView } from "@/components/tutor/generate-controls";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { listFlashcards, listTopics } from "@/modules/tutor/data";

function countDueCards(views: { status: string; dueAt: string }[]): number {
  const now = Date.now(); // evaluated server-side, outside the component render
  return views.filter((card) => card.status === "REVIEWING" && new Date(card.dueAt).getTime() <= now).length;
}

/** Flashcards — AI-generated (Pro) or manual (free), Leitner review. */
export default async function TutorFlashcardsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireAuthenticatedUser("/dashboard/tutor/flashcards");
  const entitled = await canAccessAiJournal(user);
  const params = await searchParams;
  const provider = getProviderStatus();
  const [topics, cards] = await Promise.all([listTopics(), listFlashcards(user.id)]);
  const topicTitles = new Map(topics.map((topic) => [topic.slug, topic.title]));

  const views: FlashcardView[] = cards.map((card) => {
    const progress = card.progress[0];
    return {
      id: card.id,
      question: card.question,
      answer: card.answer,
      example: card.example,
      topicTitle: card.topicSlug ? topicTitles.get(card.topicSlug) ?? null : null,
      box: progress?.box ?? 1,
      dueAt: (progress?.dueAt ?? card.createdAt).toISOString(),
      status: progress?.status ?? "REVIEWING",
      reviewCount: progress?.reviewCount ?? 0,
      correctCount: progress?.correctCount ?? 0,
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Revision flashcards"
        description="Generate cards from topics or your authorized lessons (Pro), add your own (free), and review with a documented spaced-repetition schedule."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor", href: "/dashboard/tutor" }, { label: "Flashcards" }]}
      />
      <TutorNav />
      {entitled ? (
        <FlashcardDeck
          cards={views}
          topics={topics.map((topic) => ({ slug: topic.slug, title: topic.title }))}
          providerConfigured={provider.configured}
          preselectedTopic={params.topic}
          dueCount={countDueCards(views)}
        />
      ) : (
        <TutorGate crumb="Flashcards" />
      )}
    </div>
  );
}
