import { TutorGate } from "@/components/tutor/tutor-gate";
import { TutorChat, type TutorMessageView } from "@/components/tutor/tutor-chat";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { getTutorMessages, getOwnedTutorConversation, listTutorConversations } from "@/modules/tutor/data";
import { db } from "@/lib/db";

/** Tutor chat — entitlement-gated; provider availability reported truthfully. */
export default async function TutorChatPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireAuthenticatedUser("/dashboard/tutor/chat");
  if (!(await canAccessAiJournal(user))) {
    return <TutorGate crumb="Chat" />;
  }
  const params = await searchParams;
  const provider = getProviderStatus();
  const conversations = await listTutorConversations(user.id);
  const activeId = params.c && (await getOwnedTutorConversation(user.id, params.c)) ? params.c : conversations[0]?.id ?? null;
  const messages = activeId ? await getTutorMessages(activeId) : [];
  const activeConversation = activeId ? conversations.find((conversation) => conversation.id === activeId) ?? null : null;
  const activeMeta = activeId
    ? await db.tutorConversation.findUnique({
        where: { id: activeId },
        select: { mode: true, level: true, language: true, course: { select: { title: true } }, lesson: { select: { title: true } } },
      })
    : null;

  const providerNote = !provider.configured
    ? provider.apiKey === "missing"
      ? "The configured AI provider requires an API key that is not set on this deployment — the tutor cannot answer. Topic library, courses and quizzes are unaffected."
      : "No AI provider is configured on this deployment — the tutor cannot answer. Topic library, courses and quizzes are unaffected."
    : "";

  const messageViews: TutorMessageView[] = messages.map((message) => ({
    id: message.id,
    role: message.role,
    kind: message.kind,
    content: message.content,
    provider: message.provider,
    model: message.model,
    citations: (message.citations as TutorMessageView["citations"]) ?? [],
    feedbackRating: message.feedback[0]?.rating ?? null,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI tutor chat"
        description="General Forex education and course-aware help. Answers cite retrieved sources and mark SMC/ICT/CRT as interpretive frameworks — never trade instructions, never predictions."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor", href: "/dashboard/tutor" }, { label: "Chat" }]}
      />
      <TutorNav />
      <TutorChat
        conversations={conversations.map((conversation) => ({
          id: conversation.id,
          title: conversation.title,
          mode: conversation.mode,
          level: conversation.level,
          language: conversation.language,
          updatedAt: conversation.updatedAt.toISOString(),
        }))}
        activeConversation={activeId}
        activeConversationMeta={
          activeConversation
            ? {
                mode: activeConversation.mode,
                level: activeConversation.level,
                language: activeConversation.language,
                courseTitle: activeMeta?.course?.title ?? null,
                lessonTitle: activeMeta?.lesson?.title ?? null,
              }
            : null
        }
        messages={messageViews}
        courses={[]}
        providerConfigured={provider.configured}
        providerNote={providerNote}
      />
    </div>
  );
}
