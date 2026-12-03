"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { FileText, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SafeMarkdown } from "@/components/ai-journal/safe-markdown";
import { createTutorConversationAction, summarizeLessonAction } from "@/modules/tutor/actions";

/**
 * Course-aware tutor panel (Phase 09): pick an authorized lesson, ask the
 * tutor with that lesson's context, or generate labeled AI summaries.
 * Lesson access is verified server-side on every action.
 */

export interface CourseLessonOption {
  id: string;
  title: string;
  moduleTitle: string;
  slug: string;
}

const SUMMARY_KINDS = [
  { value: "short", label: "Short summary" },
  { value: "detailed", label: "Detailed summary" },
  { value: "keyTerms", label: "Key terms" },
  { value: "objectives", label: "Objectives" },
  { value: "revisionNotes", label: "Revision notes" },
  { value: "practiceQuestions", label: "Practice questions" },
] as const;

export function CourseTutorPanel({
  courseId,
  courseTitle,
  lessons,
  providerConfigured,
  preselectedLessonId,
}: {
  courseId: string;
  courseTitle: string;
  lessons: CourseLessonOption[];
  providerConfigured: boolean;
  preselectedLessonId?: string;
}) {
  const router = useRouter();
  const [lessonId, setLessonId] = useState(preselectedLessonId ?? lessons[0]?.id ?? "");
  const [question, setQuestion] = useState("");
  const [pending, startTransition] = useTransition();
  const [summaryPending, setSummaryPending] = useState(false);
  const [summary, setSummary] = useState<{ sections: Record<string, string>; lessonSlug?: string; unavailable?: string } | null>(null);
  const selectedLesson = lessons.find((lesson) => lesson.id === lessonId) ?? null;

  const ask = () => {
    if (!lessonId || question.trim().length < 3) {
      toast.error("Pick a lesson and ask a question (a few words minimum).");
      return;
    }
    startTransition(async () => {
      const conversation = await createTutorConversationAction({
        title: `Lesson: ${selectedLesson?.title ?? "course"}`.slice(0, 80),
        courseId,
        lessonId,
        mode: "DETAILED",
      });
      if (!conversation.ok) {
        toast.error(conversation.error.message);
        return;
      }
      const { sendTutorMessageAction } = await import("@/modules/tutor/actions");
      const answer = await sendTutorMessageAction({ conversationId: conversation.data.id, question });
      if (!answer.ok) {
        toast.error(answer.error.message);
        return;
      }
      if (answer.data.providerUnavailable) {
        toast.error(answer.data.providerUnavailable);
        return;
      }
      toast.success("Answer ready — opening the conversation.");
      router.push(`/dashboard/tutor/chat?c=${conversation.data.id}`);
    });
  };

  const summarize = (kind: string) => {
    if (!lessonId) return;
    setSummaryPending(true);
    void (async () => {
      const result = await summarizeLessonAction(lessonId, [kind as never]);
      setSummaryPending(false);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      if (result.data.providerUnavailable) {
        setSummary({ sections: {}, lessonSlug: result.data.lessonSlug, unavailable: result.data.providerUnavailable });
        return;
      }
      setSummary({ sections: result.data.sections as Record<string, string>, lessonSlug: result.data.lessonSlug });
    })();
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Course context: {courseTitle}</h2>
          <p className="mt-1 text-xs text-muted-foreground">Only lessons you are authorized to open are listed. The tutor re-verifies access before using any lesson content.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-muted-foreground">
              Lesson
              <select
                aria-label="Lesson to discuss"
                value={lessonId}
                onChange={(event) => { setLessonId(event.target.value); setSummary(null); }}
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
              >
                {lessons.map((lesson) => (
                  <option key={lesson.id} value={lesson.id}>{lesson.moduleTitle} · {lesson.title}</option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <Button asChild size="sm" variant="outline" disabled={!selectedLesson}>
                <a href={`/learn/${selectedLesson?.slug ?? ""}`} target="_blank" rel="noreferrer">Open lesson page</a>
              </Button>
            </div>
          </div>

          <div className="mt-4 flex items-end gap-2">
            <label className="flex-1 space-y-1 text-xs text-muted-foreground">
              Ask about this lesson
              <textarea
                rows={2}
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                placeholder="e.g. Explain this lesson in simpler words — or: test my understanding"
                disabled={!providerConfigured}
              />
            </label>
            <Button size="sm" onClick={ask} disabled={pending || !providerConfigured}>
              {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null} Ask
            </Button>
          </div>
          {!providerConfigured ? <p className="mt-2 text-xs text-warning">No AI provider configured — summaries and answers are unavailable; nothing is simulated.</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><FileText className="size-4" aria-hidden="true" /> AI summaries</h2>
          <p className="mt-1 text-xs text-muted-foreground">Clearly-labelled AI output grounded in the lesson text. The full lesson always remains the source of truth.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {SUMMARY_KINDS.map((kind) => (
              <Button key={kind.value} size="sm" variant="outline" onClick={() => summarize(kind.value)} disabled={summaryPending || !providerConfigured || !lessonId}>
                {kind.label}
              </Button>
            ))}
          </div>
          {summary ? (
            <div className="mt-4 rounded-lg border border-primary/30 bg-primary/5 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">AI-generated</Badge>
                {summary.lessonSlug ? <a href={`/learn/${summary.lessonSlug}`} className="text-xs text-primary underline-offset-4 hover:underline">open original lesson</a> : null}
              </div>
              {summary.unavailable ? (
                <p className="mt-2 text-sm text-warning">{summary.unavailable}</p>
              ) : (
                Object.entries(summary.sections).map(([key, value]) => (
                  <div key={key} className="mt-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{kindLabel(key)}</h3>
                    <SafeMarkdown content={value} />
                  </div>
                ))
              )}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function kindLabel(key: string): string {
  return SUMMARY_KINDS.find((kind) => kind.value === key)?.label ?? key;
}
