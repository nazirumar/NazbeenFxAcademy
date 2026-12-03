"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowUp, Bot, Check, Loader2, Pencil, ThumbsDown, ThumbsUp, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { SafeMarkdown } from "@/components/ai-journal/safe-markdown";
import {
  clearConversationsAction,
  createConversationAction,
  deleteConversationAction,
  renameConversationAction,
  sendChatMessageAction,
  setMessageFeedbackAction,
} from "@/modules/ai-journal/actions";

/**
 * AI journal chat (Phase 08). Conversations are created/renamed/deleted
 * client-side through ownership-checked actions; questions are answered
 * with a journal context built server-side for the selected period. When no
 * provider is configured the panel shows a truthful unavailable state — the
 * conversation history still works.
 */

const selectClass =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

export interface ChatMessageView {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  provider: string | null;
  model: string | null;
  contextPeriod: string | null;
  contextNote: string | null;
  feedbackRating: "UP" | "DOWN" | null;
  createdAt: string;
}

export function ChatPanel({
  conversations,
  activeConversation,
  messages,
  accounts,
  strategies,
  providerConfigured,
  providerNote,
}: {
  conversations: { id: string; title: string; updatedAt: string }[];
  activeConversation: string | null;
  messages: ChatMessageView[];
  accounts: { id: string; name: string }[];
  strategies: { id: string; name: string }[];
  providerConfigured: boolean;
  providerNote: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [sending, setSending] = useState(false);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [range, setRange] = useState<"ALL" | "TODAY" | "WEEK" | "MONTH" | "CUSTOM">("MONTH");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [accountId, setAccountId] = useState("");
  const [strategyId, setStrategyId] = useState("");

  const openConversation = (id: string) => router.push(`/dashboard/ai-journal/chat?c=${id}`);

  const createConversation = () => {
    startTransition(async () => {
      const result = await createConversationAction();
      if (result.ok) {
        toast.success("Conversation created.");
        router.push(`/dashboard/ai-journal/chat?c=${result.data.id}`);
      } else {
        toast.error(result.error.message);
      }
    });
  };

  const submitRename = (id: string) => {
    startTransition(async () => {
      const result = await renameConversationAction(id, renameValue);
      if (result.ok) {
        toast.success("Conversation renamed.");
        setRenaming(null);
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  const send = () => {
    if (!activeConversation) {
      setError("Create a conversation first.");
      return;
    }
    if (question.trim().length < 3) {
      setError("Ask a question about your journal (at least a few words).");
      return;
    }
    setSending(true);
    setError(null);
    void (async () => {
      const result = await sendChatMessageAction({
        conversationId: activeConversation,
        question,
        range,
        from: range === "CUSTOM" ? customFrom : undefined,
        to: range === "CUSTOM" ? customTo : undefined,
        accountId: accountId || undefined,
        strategyId: strategyId || undefined,
      });
      setSending(false);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      if (result.data.providerUnavailable) {
        setError(result.data.providerUnavailable);
        return;
      }
      setQuestion("");
      router.refresh();
    })();
  };

  const sendFeedback = (messageId: string, rating: "UP" | "DOWN") => {
    startTransition(async () => {
      const result = await setMessageFeedbackAction(messageId, rating);
      if (result.ok) {
        toast.success(rating === "UP" ? "Feedback recorded — thanks." : "Feedback recorded — we will use it to improve.");
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
      {/* Conversations */}
      <Card>
        <CardContent className="flex max-h-[70vh] flex-col gap-3 p-4">
          <Button size="sm" onClick={createConversation} disabled={pending}>
            <Bot className="size-3.5" aria-hidden="true" /> New conversation
          </Button>
          <ul className="flex-1 space-y-1 overflow-y-auto">
            {conversations.length === 0 ? (
              <li className="py-4 text-center text-xs text-muted-foreground">No conversations yet</li>
            ) : (
              conversations.map((conversation) => (
                <li key={conversation.id} className={`rounded-lg px-2 py-1.5 ${conversation.id === activeConversation ? "bg-primary/10" : "hover:bg-secondary/60"}`}>
                  {renaming === conversation.id ? (
                    <div className="flex items-center gap-1">
                      <Input
                        aria-label="Conversation name"
                        value={renameValue}
                        onChange={(event) => setRenameValue(event.target.value)}
                        className="h-7 text-xs"
                        onKeyDown={(event) => {
                          if (event.key === "Enter") submitRename(conversation.id);
                          if (event.key === "Escape") setRenaming(null);
                        }}
                      />
                      <button aria-label="Save name" onClick={() => submitRename(conversation.id)} className="text-success"><Check className="size-3.5" /></button>
                      <button aria-label="Cancel rename" onClick={() => setRenaming(null)} className="text-muted-foreground"><X className="size-3.5" /></button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-1">
                      <button type="button" className="min-w-0 flex-1 truncate text-left text-sm text-foreground" onClick={() => openConversation(conversation.id)}>
                        {conversation.title}
                      </button>
                      <button type="button" aria-label={`Rename ${conversation.title}`} className="text-muted-foreground hover:text-foreground" onClick={() => { setRenaming(conversation.id); setRenameValue(conversation.title); }}>
                        <Pencil className="size-3" />
                      </button>
                      <ConfirmDialog
                        trigger={<button type="button" aria-label={`Delete ${conversation.title}`} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-3" /></button>}
                        title="Delete this conversation?"
                        description="All messages in the conversation are permanently removed."
                        confirmLabel="Delete conversation"
                        destructive
                        onConfirm={async () => {
                          const result = await deleteConversationAction(conversation.id);
                          if (result.ok) {
                            toast.success("Conversation deleted.");
                            if (conversation.id === activeConversation) router.push(pathname.split("?")[0]!);
                            else router.refresh();
                          } else {
                            toast.error(result.error.message);
                          }
                          return { ok: result.ok };
                        }}
                      />
                    </div>
                  )}
                </li>
              ))
            )}
          </ul>
          {conversations.length > 0 ? (
            <ConfirmDialog
              trigger={<Button size="sm" variant="outline">Clear all conversations</Button>}
              title="Clear ALL conversations?"
              description="Every conversation and message of yours is permanently removed. This cannot be undone."
              confirmLabel="Clear all"
              destructive
              onConfirm={async () => {
                const result = await clearConversationsAction();
                if (result.ok) {
                  toast.success(`Removed ${result.data.count} conversation(s).`);
                  router.push(pathname.split("?")[0]!);
                } else {
                  toast.error(result.error.message);
                }
                return { ok: result.ok };
              }}
            />
          ) : null}
        </CardContent>
      </Card>

      {/* Chat area */}
      <Card>
        <CardContent className="flex max-h-[70vh] flex-col gap-3 p-5">
          {!providerConfigured ? (
            <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
              {providerNote}
            </p>
          ) : null}
          <div className="flex-1 space-y-3 overflow-y-auto" aria-live="polite">
            {messages.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Ask about your journal — e.g. “Which pair has the best results in my journal?” or “What are my most common recorded mistakes?”
              </p>
            ) : (
              messages.map((message) => (
                <div key={message.id} className={message.role === "USER" ? "flex justify-end" : "flex justify-start"}>
                  <div className={`max-w-[85%] rounded-xl px-4 py-2.5 ${message.role === "USER" ? "bg-primary/15" : "border border-border bg-card"}`}>
                    {message.role === "ASSISTANT" ? (
                      <>
                        <SafeMarkdown content={message.content} />
                        <p className="mt-2 text-[11px] text-muted-foreground">
                          {message.contextPeriod ? `Data period: ${message.contextPeriod}` : "Data period: not recorded"}
                          {message.contextNote ? ` · ${message.contextNote}` : ""}
                          {message.provider ? ` · ${message.provider}/${message.model ?? ""}` : ""}
                        </p>
                        <div className="mt-1.5 flex items-center gap-2">
                          <button
                            type="button"
                            aria-label="Helpful response"
                            aria-pressed={message.feedbackRating === "UP"}
                            className={message.feedbackRating === "UP" ? "text-success" : "text-muted-foreground hover:text-foreground"}
                            onClick={() => sendFeedback(message.id, "UP")}
                          >
                            <ThumbsUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Not helpful"
                            aria-pressed={message.feedbackRating === "DOWN"}
                            className={message.feedbackRating === "DOWN" ? "text-destructive" : "text-muted-foreground hover:text-foreground"}
                            onClick={() => sendFeedback(message.id, "DOWN")}
                          >
                            <ThumbsDown className="size-3.5" />
                          </button>
                        </div>
                      </>
                    ) : (
                      <p className="whitespace-pre-wrap text-sm">{message.content}</p>
                    )}
                  </div>
                </div>
              ))
            )}
            {sending ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Building journal context and waiting for the provider…
              </div>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-4">
            <label className="space-y-1 text-xs text-muted-foreground">
              Data period
              <select aria-label="Data period" className={selectClass} value={range} onChange={(event) => setRange(event.target.value as "ALL" | "TODAY" | "WEEK" | "MONTH" | "CUSTOM")}>
                <option value="ALL">All time</option>
                <option value="TODAY">Today</option>
                <option value="WEEK">Last 7 days</option>
                <option value="MONTH">This month</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </label>
            {range === "CUSTOM" ? (
              <>
                <label className="space-y-1 text-xs text-muted-foreground">
                  From
                  <Input aria-label="Custom period from" type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} />
                </label>
                <label className="space-y-1 text-xs text-muted-foreground">
                  To
                  <Input aria-label="Custom period to" type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} />
                </label>
              </>
            ) : (
              <>
                <label className="space-y-1 text-xs text-muted-foreground">
                  Account
                  <select aria-label="Account filter" className={selectClass} value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                    <option value="">All accounts</option>
                    {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-xs text-muted-foreground">
                  Strategy
                  <select aria-label="Strategy filter" className={selectClass} value={strategyId} onChange={(event) => setStrategyId(event.target.value)}>
                    <option value="">All strategies</option>
                    {strategies.map((strategy) => <option key={strategy.id} value={strategy.id}>{strategy.name}</option>)}
                  </select>
                </label>
              </>
            )}
          </div>
          <div className="flex items-end gap-2">
            <Field className="flex-1">
              <FieldLabel htmlFor="chat-question">Ask your AI journal assistant</FieldLabel>
              <textarea
                id="chat-question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    send();
                  }
                }}
                rows={2}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                placeholder={activeConversation ? "e.g. Compare my London and New York session results" : "Create a conversation first"}
                disabled={!activeConversation || sending || !providerConfigured}
              />
            </Field>
            <Button size="icon" aria-label="Send question" onClick={send} disabled={!activeConversation || sending || !providerConfigured || question.trim().length < 3}>
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
          </div>
          {!providerConfigured ? (
            <p className="text-xs text-muted-foreground">
              The AI features need a configured provider. Your <Link href="/dashboard/journal" className="underline">journal</Link> and deterministic analytics keep working — nothing is simulated here.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
