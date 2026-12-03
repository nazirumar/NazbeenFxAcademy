"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowUp, Check, GraduationCap, Loader2, Pencil, ThumbsDown, ThumbsUp, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { SafeMarkdown } from "@/components/ai-journal/safe-markdown";
import {
  clearTutorConversationsAction,
  createTutorConversationAction,
  deleteTutorConversationAction,
  renameTutorConversationAction,
  sendTutorMessageAction,
  setTutorMessageFeedbackAction,
} from "@/modules/tutor/actions";
import type { Citation } from "@/modules/tutor/actions";

/**
 * AI tutor chat (Phase 09). Conversations carry a teaching mode + level +
 * language; assistant answers show their citations (retrieved sources) and
 * a link to the original lesson when course material grounded the answer.
 * Without a configured provider the truthful unavailability state shows and
 * history management still works.
 */

const MODES = [
  { value: "SIMPLE", label: "Simple" },
  { value: "DETAILED", label: "Detailed" },
  { value: "STEP_BY_STEP", label: "Step by step" },
  { value: "EXAMPLE", label: "Example" },
  { value: "COMPARE", label: "Compare" },
  { value: "REVISION", label: "Revision summary" },
  { value: "ASK_ME", label: "Ask me questions" },
  { value: "QUIZ_ME", label: "Quiz me" },
] as const;

const LEVELS = [
  { value: "BEGINNER", label: "Beginner" },
  { value: "INTERMEDIATE", label: "Intermediate" },
  { value: "ADVANCED", label: "Advanced" },
] as const;

const selectClass =
  "h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

export interface TutorMessageView {
  id: string;
  role: "USER" | "ASSISTANT";
  kind: "CHAT" | "SUMMARY";
  content: string;
  provider: string | null;
  model: string | null;
  citations: {
    ref: number;
    title: string;
    sourceType: string;
    courseTitle: string | null;
    lessonTitle: string | null;
    lessonSlug: string | null;
    sectionTitle: string | null;
  }[];
  feedbackRating: "UP" | "DOWN" | null;
}

export function TutorChat({
  conversations,
  activeConversation,
  activeConversationMeta,
  messages,
  courses,
  providerConfigured,
  providerNote,
}: {
  conversations: { id: string; title: string; mode: string; level: string; language: string; updatedAt: string }[];
  activeConversation: string | null;
  activeConversationMeta: { mode: string; level: string; language: string; courseTitle: string | null; lessonTitle: string | null } | null;
  messages: TutorMessageView[];
  courses: { id: string; title: string }[];
  providerConfigured: boolean;
  providerNote: string;
}) {
  void courses;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [sending, setSending] = useState(false);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [mode, setMode] = useState<"SIMPLE" | "DETAILED" | "STEP_BY_STEP" | "EXAMPLE" | "COMPARE" | "REVISION" | "ASK_ME" | "QUIZ_ME">((activeConversationMeta?.mode as never) ?? "DETAILED");
  const [level, setLevel] = useState<"BEGINNER" | "INTERMEDIATE" | "ADVANCED">((activeConversationMeta?.level as never) ?? "BEGINNER");
  const [language, setLanguage] = useState<"EN" | "HA">((activeConversationMeta?.language as never) ?? "EN");

  const createConversation = () => {
    startTransition(async () => {
      const result = await createTutorConversationAction({ mode, level, language });
      if (result.ok) {
        toast.success("Conversation created.");
        router.push(`/dashboard/tutor/chat?c=${result.data.id}`);
      } else {
        toast.error(result.error.message);
      }
    });
  };

  const submitRename = (id: string) => {
    startTransition(async () => {
      const result = await renameTutorConversationAction(id, renameValue);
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
      setError("Ask a question about Forex or your course (at least a few words).");
      return;
    }
    setSending(true);
    setError(null);
    void (async () => {
      const result = await sendTutorMessageAction({ conversationId: activeConversation, question });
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
      const result = await setTutorMessageFeedbackAction(messageId, rating);
      if (result.ok) {
        toast.success("Feedback recorded — thanks.");
        router.refresh();
      } else {
        toast.error(result.error.message);
      }
    });
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
      <Card>
        <CardContent className="flex max-h-[70vh] flex-col gap-3 p-4">
          <Button size="sm" onClick={createConversation} disabled={pending || !providerConfigured}>
            <GraduationCap className="size-3.5" aria-hidden="true" /> New conversation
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
                      <button type="button" aria-label="Save name" onClick={() => submitRename(conversation.id)} className="text-success"><Check className="size-3.5" /></button>
                      <button type="button" aria-label="Cancel rename" onClick={() => setRenaming(null)} className="text-muted-foreground"><X className="size-3.5" /></button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-1">
                      <button type="button" className="min-w-0 flex-1 truncate text-left text-sm text-foreground" onClick={() => router.push(`/dashboard/tutor/chat?c=${conversation.id}`)}>
                        {conversation.title}
                      </button>
                      <button type="button" aria-label={`Rename ${conversation.title}`} className="text-muted-foreground hover:text-foreground" onClick={() => { setRenaming(conversation.id); setRenameValue(conversation.title); }}>
                        <Pencil className="size-3" />
                      </button>
                      <ConfirmDialog
                        trigger={<button type="button" aria-label={`Delete ${conversation.title}`} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-3" /></button>}
                        title="Delete this conversation?"
                        description="All messages are permanently removed."
                        confirmLabel="Delete conversation"
                        destructive
                        onConfirm={async () => {
                          const result = await deleteTutorConversationAction(conversation.id);
                          if (result.ok) {
                            toast.success("Conversation deleted.");
                            if (conversation.id === activeConversation) router.push("/dashboard/tutor/chat");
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
              title="Clear ALL tutor conversations?"
              description="Every conversation of yours is permanently removed."
              confirmLabel="Clear all"
              destructive
              onConfirm={async () => {
                const result = await clearTutorConversationsAction();
                if (result.ok) {
                  toast.success(`Removed ${result.data.count} conversation(s).`);
                  router.push("/dashboard/tutor/chat");
                } else {
                  toast.error(result.error.message);
                }
                return { ok: result.ok };
              }}
            />
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex max-h-[70vh] flex-col gap-3 p-5">
          {!providerConfigured ? (
            <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
              {providerNote}
            </p>
          ) : null}
          {activeConversationMeta?.courseTitle ? (
            <p className="rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
              Course context: <span className="text-foreground">{activeConversationMeta.courseTitle}</span>
              {activeConversationMeta.lessonTitle ? <> · Lesson: <span className="text-foreground">{activeConversationMeta.lessonTitle}</span></> : null}
              {" "}— access is verified before any lesson content is used.
            </p>
          ) : null}

          <div className="flex-1 space-y-3 overflow-y-auto" aria-live="polite">
            {messages.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Ask anything — “What is a pip?”, “Explain Fair Value Gaps”, “How does position sizing work?” — or pick Quiz me mode.
              </p>
            ) : (
              messages.map((message) => (
                <div key={message.id} className={message.role === "USER" ? "flex justify-end" : "flex justify-start"}>
                  <div className={`max-w-[85%] rounded-xl px-4 py-2.5 ${message.role === "USER" ? "bg-primary/15" : "border border-border bg-card"}`}>
                    {message.role === "ASSISTANT" ? (
                      <>
                        <SafeMarkdown content={message.content} />
                        {message.citations.length > 0 ? (
                          <div className="mt-2 rounded-lg border border-border bg-secondary/40 p-2.5">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Sources used</p>
                            <ol className="mt-1 space-y-0.5">
                              {message.citations.map((citation) => (
                                <li key={citation.ref} className="text-xs text-muted-foreground">
                                  [{citation.ref}] {citation.title}
                                  {citation.lessonSlug ? (
                                    <> · <Link href={`/learn/${citation.lessonSlug}`} className="text-primary underline-offset-4 hover:underline">open lesson</Link></>
                                  ) : null}
                                </li>
                              ))}
                            </ol>
                          </div>
                        ) : (
                          <p className="mt-2 text-[11px] text-muted-foreground">No knowledge-base sources were used for this answer.</p>
                        )}
                        <p className="mt-1.5 text-[11px] text-muted-foreground">
                          {message.provider ? `${message.provider}/${message.model ?? ""}` : ""}
                          {message.kind === "SUMMARY" ? " · AI-generated summary" : ""}
                        </p>
                        <div className="mt-1.5 flex items-center gap-2">
                          <button
                            type="button"
                            aria-label="Helpful answer"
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
                <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Retrieving knowledge and waiting for the tutor…
              </div>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-4">
            <label className="space-y-1 text-xs text-muted-foreground">
              Teaching mode
              <select aria-label="Teaching mode" className={selectClass} value={mode} onChange={(event) => setMode(event.target.value as typeof mode)} disabled={!!activeConversation}>
                {MODES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Level
              <select aria-label="Learning level" className={selectClass} value={level} onChange={(event) => setLevel(event.target.value as typeof level)} disabled={!!activeConversation}>
                {LEVELS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Language
              <select aria-label="Answer language" className={selectClass} value={language} onChange={(event) => setLanguage(event.target.value as typeof language)} disabled={!!activeConversation}>
                <option value="EN">English</option>
                <option value="HA">Hausa (best effort)</option>
              </select>
            </label>
            <p className="self-end text-xs text-muted-foreground">Mode, level and language are set when the conversation starts.</p>
          </div>

          <div className="flex items-end gap-2">
            <Field className="flex-1">
              <FieldLabel htmlFor="tutor-question">Ask the AI tutor</FieldLabel>
              <textarea
                id="tutor-question"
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
                placeholder={activeConversation ? "e.g. Explain the difference between a breaker block and an order block" : "Create a conversation first"}
                disabled={!activeConversation || sending || !providerConfigured}
              />
            </Field>
            <Button size="icon" aria-label="Send question" onClick={send} disabled={!activeConversation || sending || !providerConfigured || question.trim().length < 3}>
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

