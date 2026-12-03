"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { createDiscussionAction } from "@/modules/community/actions";

const TYPES = [
  { value: "GENERAL", label: "Discussion" },
  { value: "QUESTION", label: "Question (accept an answer)" },
  { value: "EDUCATIONAL_ANALYSIS", label: "Educational analysis" },
  { value: "STRATEGY_DISCUSSION", label: "Strategy discussion" },
  { value: "COURSE_QUESTION", label: "Course question" },
] as const;

export interface SpaceOption {
  id: string;
  name: string;
  slug: string;
  kind: string;
  courseTitle?: string | null;
}

/**
 * New discussion editor (client). Markdown is rendered and sanitized
 * server-side at write time; the preview here is plain text escaping — the
 * authoritative rendering is the stored, sanitized bodyHtml.
 */
export function DiscussionEditor({
  spaces,
  defaultSpaceId,
  lessonId,
  lessonTitle,
}: {
  spaces: SpaceOption[];
  defaultSpaceId?: string;
  lessonId?: string;
  lessonTitle?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [spaceId, setSpaceId] = useState(defaultSpaceId ?? spaces[0]?.id ?? "");
  const [type, setType] = useState<string>("GENERAL");
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  const selectedSpace = spaces.find((space) => space.id === spaceId);
  const isStaffSpace = selectedSpace?.slug === "academy-announcements";

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const result = await createDiscussionAction({
        spaceId,
        title,
        type,
        body,
        tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean),
        lessonId: lessonId ?? null,
      });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      toast.success("Discussion published.");
      router.push(`/community/discussions/${result.data.id}`);
    });
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {lessonId && lessonTitle ? (
        <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted-foreground">
          This discussion is linked to the lesson <strong>{lessonTitle}</strong> — it will be visible only to students
          with access to the same course.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="space">Space</Label>
          <select
            id="space"
            value={spaceId}
            onChange={(event) => { setSpaceId(event.target.value); setType("GENERAL"); }}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            {spaces.map((space) => (
              <option key={space.id} value={space.id}>
                {space.name}{space.courseTitle ? ` (${space.courseTitle})` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="type">Type</Label>
          <select
            id="type"
            value={type}
            onChange={(event) => setType(event.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            {TYPES.filter((item) => item.value !== "COURSE_QUESTION" || lessonId || selectedSpace?.kind === "COURSE").map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="title">Title</Label>
        <Input id="title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={140} placeholder="What is your discussion about?" />
        <p className="text-xs text-muted-foreground">8-140 characters. Questions get clearer answers when the title states the actual question.</p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="tags">Tags (optional, comma-separated)</Label>
        <Input id="tags" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="risk-management, position-sizing" />
        <p className="text-xs text-muted-foreground">Up to 5 tags; lowercase letters, numbers and dashes.</p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="body">Body (Markdown)</Label>
        <Textarea
          id="body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={12}
          placeholder={"**Bold**, _italic_, `code`, lists and [links](https://…) are supported.\n\nEducational content only — no signals, no profit claims, no price predictions."}
        />
        <p className="text-xs text-muted-foreground">20-8000 characters. Markdown is rendered server-side and sanitized; raw HTML is stripped.</p>
      </div>

      {isStaffSpace ? (
        <p className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm text-primary">
          Academy Announcements is staff-posted. If you are not staff, your post will be rejected — pick another space.
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" disabled={pending || spaces.length === 0}>
          {pending ? "Publishing…" : "Publish discussion"}
        </Button>
      </div>
    </form>
  );
}
