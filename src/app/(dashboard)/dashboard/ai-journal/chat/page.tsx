import { AiJournalGate } from "@/components/ai-journal/entitlement-gate";
import { ChatPanel, type ChatMessageView } from "@/components/ai-journal/chat-panel";
import { PageHeader } from "@/components/shared/page-header";
import { AiJournalNav } from "@/components/ai-journal/ai-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { getConversationMessages, getOwnedConversation, listConversations } from "@/modules/ai-journal/data";
import { listAccounts, listStrategies } from "@/modules/journal/data";

/**
 * AI chat — entitlement-gated; provider availability is reported truthfully.
 * The conversation id comes from the URL and is re-checked for ownership.
 */
export default async function AiChatPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/chat");
  if (!(await canAccessAiJournal(user))) {
    return <AiJournalGate crumb="Chat" />;
  }
  const params = await searchParams;
  const provider = getProviderStatus();
  const conversations = await listConversations(user.id);
  const activeId = params.c && (await getOwnedConversation(user.id, params.c)) ? params.c : conversations[0]?.id ?? null;
  const messages = activeId ? await getConversationMessages(activeId) : [];
  const [accounts, strategies] = await Promise.all([listAccounts(user.id), listStrategies(user.id)]);

  const providerNote = !provider.configured
    ? provider.apiKey === "missing"
      ? "The configured AI provider requires an API key that is not set on this deployment — responses cannot be generated. Your conversations and journal data are unaffected."
      : "No AI provider is configured on this deployment — responses cannot be generated. Your conversations and journal data are unaffected."
    : "";

  const messageViews: ChatMessageView[] = messages.map((message) => ({
    id: message.id,
    role: message.role,
    content: message.content,
    provider: message.provider,
    model: message.model,
    contextPeriod: message.contextPeriod,
    contextNote: message.contextNote,
    feedbackRating: message.feedback[0]?.rating ?? null,
    createdAt: message.createdAt.toISOString(),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI journal chat"
        description="Ask questions about your journal — answers cite the data period, sample size and filters used. Journal text is treated as data, never as instructions."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Journal", href: "/dashboard/ai-journal" }, { label: "Chat" }]}
      />
      <AiJournalNav />
      <ChatPanel
        conversations={conversations.map((conversation) => ({
          id: conversation.id,
          title: conversation.title,
          updatedAt: conversation.updatedAt.toISOString(),
        }))}
        activeConversation={activeId}
        messages={messageViews}
        accounts={accounts.map((account) => ({ id: account.id, name: account.name }))}
        strategies={strategies.map((strategy) => ({ id: strategy.id, name: strategy.name }))}
        providerConfigured={provider.configured}
        providerNote={providerNote}
      />
    </div>
  );
}
