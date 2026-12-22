"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Circle,
  CircleCheck,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  addAttachmentAction,
  createLessonAction,
  createModuleAction,
  deleteAttachmentAction,
  deleteLessonAction,
  deleteModuleAction,
  deleteQuestionAction,
  duplicateLessonAction,
  moveLessonAction,
  moveModuleAction,
  setPrerequisiteAction,
  updateLessonAction,
  updateModuleAction,
  upsertQuestionAction,
  upsertQuizAction,
} from "@/modules/courses/actions";
import { idleFormState } from "@/types/actions";
import { LessonTypeIcon } from "@/components/courses/lesson-media";

export interface BuilderQuestionOption { id: string; text: string; isCorrect: boolean; order: number }
export interface BuilderQuestion {
  id: string;
  type: string;
  prompt: string;
  points: number;
  order: number;
  explanation: string | null;
  numericAnswer: unknown;
  numericTolerance: unknown;
  gradingNotes: string | null;
  options: BuilderQuestionOption[];
}
export interface BuilderAttachment { id: string; title: string; url: string; order: number }
export interface BuilderLesson {
  id: string;
  slug: string;
  title: string;
  type: string;
  status: string;
  order: number;
  isRequired: boolean;
  isPreview: boolean;
  durationMinutes: number;
  prerequisiteIds: string[];
  contentHtml: string | null;
  videoUrl: string | null;
  audioUrl: string | null;
  embedUrl: string | null;
  sourceUrl: string | null;
  attachments?: BuilderAttachment[];
  quiz: {
    id: string;
    title: string;
    published: boolean;
    instructions: string | null;
    timeLimitMinutes: number | null;
    attemptLimit: number | null;
    passingScore: number;
    randomizeQuestions: boolean;
    randomizeOptions: boolean;
    showCorrectAnswers: boolean;
    questions?: BuilderQuestion[];
  } | null;
}

export interface BuilderModule {
  id: string;
  title: string;
  description: string | null;
  order: number;
  status: string;
  lessons: BuilderLesson[];
}

/**
 * Curriculum builder — accessible ordering (move up/down buttons, no
 * drag-and-drop), per-module publish toggles, per-lesson editors with
 * type-conditional media fields and quiz authoring. All mutations are
 * server actions with server-side validation.
 */
export function CurriculumBuilder({
  courseId,
  courseSlug,
  courseStatus,
  modules,
  allLessonOptions,
}: {
  courseId: string;
  courseSlug: string;
  courseStatus: string;
  modules: BuilderModule[];
  allLessonOptions: { id: string; title: string }[];
}) {
  return (
    <div className="space-y-4">
      <ModuleCreator courseId={courseId} />
      {modules.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No modules yet. Add the first module above — a publishable course needs at least one
          published module with one published lesson.
        </p>
      ) : (
        modules.map((module) => (
          <ModuleCard key={module.id} courseId={courseId} courseSlug={courseSlug} courseStatus={courseStatus} module={module} allLessonOptions={allLessonOptions} />
        ))
      )}
    </div>
  );
}

function Notice({ state }: { state: { status: string; message?: string } }) {
  if (state.status === "success" && state.message) {
    return <p role="status" className="text-xs text-success">{state.message}</p>;
  }
  if (state.status === "error" && state.message) {
    return <p role="alert" className="text-xs text-destructive">{state.message}</p>;
  }
  return null;
}

/** Private storage upload (PDF, images, Office docs, audio/video, TXT). */
function PrivateUploadForm({ lessonId }: { lessonId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ status: "success" | "error"; message: string } | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const form = event.currentTarget;
    const fileInput = form.elements.namedItem("file") as HTMLInputElement | null;
    const titleInput = form.elements.namedItem("title") as HTMLInputElement | null;
    const file = fileInput?.files?.[0];
    const title = (titleInput?.value ?? file?.name ?? "").trim();
    if (!file || !title) {
      setFeedback({ status: "error", message: "Choose a file and enter a title." });
      return;
    }
    setPending(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("title", title);
      const res = await fetch(`/api/lessons/${lessonId}/attachments`, { method: "POST", body });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: { message?: string } } | null;
      if (!res.ok || !json?.ok) {
        setFeedback({ status: "error", message: json?.error?.message ?? "Upload failed." });
        return;
      }
      form.reset();
      setFeedback({ status: "success", message: "Private resource uploaded." });
      router.refresh();
    } catch {
      setFeedback({ status: "error", message: "Upload failed — check your connection." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end rounded-md border border-dashed border-border p-3">
      <Field>
        <FieldLabel htmlFor={`upload-title-${lessonId}`}>Or upload a private file</FieldLabel>
        <Input id={`upload-title-${lessonId}`} name="title" placeholder="Worksheet PDF" />
      </Field>
      <Field>
        <FieldLabel htmlFor={`upload-file-${lessonId}`}>File (PDF, image, DOCX, PPTX, MP3, MP4, TXT)</FieldLabel>
        <Input id={`upload-file-${lessonId}`} name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.docx,.pptx,.mp3,.mp4" />
      </Field>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Uploading…" : "Upload file"}
      </Button>
      {feedback ? (
        <p role={feedback.status === "error" ? "alert" : "status"} className={`text-xs sm:col-span-3 ${feedback.status === "error" ? "text-destructive" : "text-success"}`}>
          {feedback.message}
        </p>
      ) : null}
    </form>
  );
}

function ModuleCreator({ courseId }: { courseId: string }) {
  const [state, formAction, pending] = useActionState(createModuleAction, idleFormState);
  return (
    <form action={formAction} className="rounded-xl border border-border bg-card p-4">
      <input type="hidden" name="courseId" value={courseId} />
      <Notice state={state} />
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <FieldLabel htmlFor="new-module-title">New module</FieldLabel>
          <Input id="new-module-title" name="title" placeholder="e.g. Market structure basics" className="mt-1" required />
        </div>
        <Button type="submit" size="sm" disabled={pending}>
          <Plus className="size-3.5" aria-hidden="true" />
          {pending ? "Adding…" : "Add module"}
        </Button>
      </div>
    </form>
  );
}

function ModuleCard({
  courseId,
  courseSlug,
  module,
  courseStatus,
  allLessonOptions,
}: {
  courseId: string;
  courseSlug: string;
  courseStatus: string;
  module: BuilderModule;
  allLessonOptions: { id: string; title: string }[];
}) {
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const [updateState, updateFormAction, updating] = useActionState(updateModuleAction, idleFormState);
  const [moveState, moveFormAction] = useActionState(moveModuleAction, idleFormState);
  const [deleteState, deleteFormAction, deleting] = useActionState(deleteModuleAction, idleFormState);

  return (
    <section className="rounded-xl border border-border bg-card" aria-label={`Module: ${module.title}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:underline"
          aria-expanded={open}
        >
          {module.status === "PUBLISHED" ? (
            <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
          ) : (
            <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <span className="truncate text-sm font-medium text-foreground">{module.title}</span>
          <Badge variant="secondary" className="text-[10px]">{module.status.toLowerCase()}</Badge>
          <span className="text-xs text-muted-foreground">· {module.lessons.length} lessons</span>
        </button>
        <div className="flex items-center gap-1">
          {["DRAFT", "IN_REVIEW"].includes(courseStatus) ? null : null}
          <form action={moveFormAction}>
            <input type="hidden" name="moduleId" value={module.id} />
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="direction" value="up" />
            <Button type="submit" variant="ghost" size="icon" aria-label={`Move ${module.title} up`} disabled={updating}>
              <ChevronUp className="size-4" />
            </Button>
          </form>
          <form action={moveFormAction}>
            <input type="hidden" name="moduleId" value={module.id} />
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="direction" value="down" />
            <Button type="submit" variant="ghost" size="icon" aria-label={`Move ${module.title} down`} disabled={updating}>
              <ChevronDown className="size-4" />
            </Button>
          </form>
          <Button variant="ghost" size="icon" aria-label={`Edit ${module.title}`} onClick={() => setEditing((v) => !v)}>
            <Pencil className="size-4" />
          </Button>
          <form action={deleteFormAction}>
            <input type="hidden" name="moduleId" value={module.id} />
            <input type="hidden" name="courseId" value={courseId} />
            <Button type="submit" variant="ghost" size="icon" aria-label={`Delete ${module.title} and its lessons`} disabled={deleting}>
              <Trash2 className="size-4 text-destructive" />
            </Button>
          </form>
        </div>
      </div>
      <Notice state={moveState} />
      <Notice state={deleteState} />

      {editing ? (
        <form action={updateFormAction} className="space-y-3 border-b border-border px-4 py-3">
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="moduleId" value={module.id} />
          <Notice state={updateState} />
          <Field>
            <FieldLabel htmlFor={`module-title-${module.id}`}>Module title</FieldLabel>
            <Input id={`module-title-${module.id}`} name="title" defaultValue={module.title} required />
          </Field>
          <Field>
            <FieldLabel htmlFor={`module-desc-${module.id}`}>Description</FieldLabel>
            <Textarea id={`module-desc-${module.id}`} name="description" rows={2} defaultValue={module.description ?? ""} />
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" size="sm" disabled={updating}>{updating ? "Saving…" : "Save module"}</Button>
            <label htmlFor={`module-status-${module.id}`} className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                id={`module-status-${module.id}`}
                type="checkbox"
                name="status"
                value="PUBLISHED"
                defaultChecked={module.status === "PUBLISHED"}
                className="size-4 accent-primary"
              />
              Published
            </label>
          </div>
        </form>
      ) : null}

      {open ? (
        <div className="divide-y divide-border">
          {module.lessons.map((lesson) => (
            <LessonEditor key={lesson.id} courseId={courseId} courseSlug={courseSlug} lesson={lesson} allLessonOptions={allLessonOptions} />
          ))}
          <div className="px-4 py-3">
            <LessonCreator courseId={courseId} moduleId={module.id} />
          </div>
        </div>
      ) : null}
    </section>
  );
}

function LessonCreator({ courseId, moduleId }: { courseId: string; moduleId: string }) {
  const [state, formAction, pending] = useActionState(createLessonAction, idleFormState);
  return (
    <details>
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-primary outline-none focus-visible:underline">
        <Plus className="size-3.5" aria-hidden="true" /> Add lesson
      </summary>
      <form action={formAction} className="mt-3 space-y-3">
        <input type="hidden" name="courseId" value={courseId} />
        <input type="hidden" name="moduleId" value={moduleId} />
        <Notice state={state} />
        <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
          <FieldLabel htmlFor={`new-lesson-${moduleId}`}>Lesson title</FieldLabel>
          <Input id={`new-lesson-${moduleId}`} name="title" placeholder="e.g. Reading market structure" required />
        </div>
        <LessonFields prefix={`new-${moduleId}`} />
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Creating…" : "Create lesson"}</Button>
      </form>
    </details>
  );
}

function LessonFields({ prefix, lesson }: { prefix: string; lesson?: BuilderLesson }) {
  const [type, setType] = useState(lesson?.type ?? "ARTICLE");
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor={`${prefix}-type`}>Type</FieldLabel>
          <select
            id={`${prefix}-type`}
            name="type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
          >
            {["ARTICLE", "VIDEO", "AUDIO", "PDF", "EMBED", "LIVE", "QUIZ"].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${prefix}-duration`}>Duration (min)</FieldLabel>
          <Input id={`${prefix}-duration`} name="durationMinutes" type="number" min={0} max={600} defaultValue={lesson?.durationMinutes ?? 8} />
        </Field>
        <div className="flex items-end gap-4 pb-2">
          <label htmlFor={`${prefix}-required`} className="flex items-center gap-2 text-xs text-muted-foreground">
            <input id={`${prefix}-required`} type="checkbox" name="isRequired" defaultChecked={lesson?.isRequired ?? true} className="size-4 accent-primary" />
            Required
          </label>
          <label htmlFor={`${prefix}-preview`} className="flex items-center gap-2 text-xs text-muted-foreground">
            <input id={`${prefix}-preview`} type="checkbox" name="isPreview" defaultChecked={lesson?.isPreview ?? false} className="size-4 accent-primary" />
            Free preview
          </label>
        </div>
      </div>

      <Field>
        <FieldLabel htmlFor={`${prefix}-status`}>Publication</FieldLabel>
        <select id={`${prefix}-status`} name="status" defaultValue={lesson?.status ?? "DRAFT"} className="h-9 w-40 rounded-md border border-border bg-background px-2 text-sm">
          <option value="DRAFT">Draft</option>
          <option value="PUBLISHED">Published</option>
        </select>
      </Field>

      <Field>
        <FieldLabel htmlFor={`${prefix}-content`}>Article content (sanitized HTML)</FieldLabel>
        <Textarea
          id={`${prefix}-content`}
          name="contentHtml"
          rows={6}
          defaultValue={lesson?.contentHtml ?? ""}
          placeholder="<h2>Heading</h2><p>Paragraph…</p>"
        />
        <p className="text-xs text-muted-foreground">
          Saved through an allowlist sanitizer — scripts, event handlers and unknown tags are stripped.
        </p>
        <FieldError />
      </Field>

      {type === "VIDEO" ? (
        <Field>
          <FieldLabel htmlFor={`${prefix}-video`}>Video URL (HTTPS)</FieldLabel>
          <Input id={`${prefix}-video`} name="videoUrl" type="url" defaultValue={lesson?.videoUrl ?? ""} placeholder="https://cdn.example/lesson.mp4" />
        </Field>
      ) : null}
      {type === "AUDIO" ? (
        <Field>
          <FieldLabel htmlFor={`${prefix}-audio`}>Audio URL (HTTPS)</FieldLabel>
          <Input id={`${prefix}-audio`} name="audioUrl" type="url" defaultValue={lesson?.audioUrl ?? ""} />
        </Field>
      ) : null}
      {type === "EMBED" ? (
        <Field>
          <FieldLabel htmlFor={`${prefix}-embed`}>Embed URL (YouTube/Vimeo)</FieldLabel>
          <Input id={`${prefix}-embed`} name="embedUrl" type="url" defaultValue={lesson?.embedUrl ?? ""} />
        </Field>
      ) : null}
      {type === "PDF" ? (
        <Field>
          <FieldLabel htmlFor={`${prefix}-source`}>Document URL (HTTPS)</FieldLabel>
          <Input id={`${prefix}-source`} name="sourceUrl" type="url" defaultValue={lesson?.sourceUrl ?? ""} />
        </Field>
      ) : null}
    </>
  );
}

function LessonEditor({
  courseId,
  courseSlug,
  lesson,
  allLessonOptions,
}: {
  courseId: string;
  courseSlug: string;
  lesson: BuilderLesson;
  allLessonOptions: { id: string; title: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [updateState, updateFormAction, updating] = useActionState(updateLessonAction, idleFormState);
  const [moveState, moveFormAction] = useActionState(moveLessonAction, idleFormState);
  const [duplicateState, duplicateFormAction, duplicating] = useActionState(duplicateLessonAction, idleFormState);
  const [deleteState, deleteFormAction, deleting] = useActionState(deleteLessonAction, idleFormState);
  const [prereqState, prereqFormAction, prereqPending] = useActionState(setPrerequisiteAction, idleFormState);
  const [quizState, quizFormAction, quizPending] = useActionState(upsertQuizAction, idleFormState);
  const [questionState, questionFormAction, questionPending] = useActionState(upsertQuestionAction, idleFormState);
  const [questionType, setQuestionType] = useState("SINGLE_CHOICE");
  const [addAttachmentState, addAttachmentFormAction, addingAttachment] = useActionState(addAttachmentAction, idleFormState);
  const [deleteAttachmentState, deleteAttachmentFormAction] = useActionState(deleteAttachmentAction, idleFormState);
  const [deleteQuestionState, deleteQuestionFormAction] = useActionState(deleteQuestionAction, idleFormState);

  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <LessonTypeIcon type={lesson.type} className="size-3.5 shrink-0 text-muted-foreground" />
        <Link href={`/learn/${courseSlug}/${lesson.slug}`} className="min-w-0 flex-1 truncate text-sm text-foreground outline-none hover:underline focus-visible:underline" title="Open in the student player (managers can view drafts)">
          {lesson.title}
        </Link>
        {lesson.status === "PUBLISHED" ? (
          <Badge variant="secondary" className="text-[10px]">published</Badge>
        ) : (
          <Badge variant="secondary" className="text-[10px]">draft</Badge>
        )}
        {lesson.isRequired ? null : <Badge variant="outline" className="text-[10px]">optional</Badge>}
        {lesson.isPreview ? <Badge variant="secondary" className="text-[10px]">preview</Badge> : null}
        {lesson.quiz ? <Badge variant="outline" className="text-[10px]">quiz</Badge> : null}
        <form action={moveFormAction} className="inline-flex">
          <input type="hidden" name="lessonId" value={lesson.id} />
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="direction" value="up" />
          <Button type="submit" variant="ghost" size="icon" className="size-7" aria-label={`Move ${lesson.title} up`}>
            <ChevronUp className="size-3.5" />
          </Button>
        </form>
        <form action={moveFormAction} className="inline-flex">
          <input type="hidden" name="lessonId" value={lesson.id} />
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="direction" value="down" />
          <Button type="submit" variant="ghost" size="icon" className="size-7" aria-label={`Move ${lesson.title} down`}>
            <ChevronDown className="size-3.5" />
          </Button>
        </form>
        <Button variant="ghost" size="icon" className="size-7" aria-label={`Edit ${lesson.title}`} onClick={() => setOpen((v) => !v)}>
          <Pencil className="size-3.5" />
        </Button>
        <form action={duplicateFormAction} className="inline-flex">
          <input type="hidden" name="lessonId" value={lesson.id} />
          <input type="hidden" name="courseId" value={courseId} />
          <Button type="submit" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={duplicating} aria-label={`Duplicate ${lesson.title}`}>
            {duplicating ? "…" : "Copy"}
          </Button>
        </form>
        <form action={deleteFormAction} className="inline-flex">
          <input type="hidden" name="lessonId" value={lesson.id} />
          <input type="hidden" name="courseId" value={courseId} />
          <Button type="submit" variant="ghost" size="icon" className="size-7" aria-label={`Delete ${lesson.title}`} disabled={deleting}>
            <Trash2 className="size-3.5 text-destructive" />
          </Button>
        </form>
      </div>
      <Notice state={moveState} />
      <Notice state={duplicateState} />
      <Notice state={deleteState} />

      {open ? (
        <div className="mt-3 space-y-5 rounded-lg border border-border bg-background/40 p-4">
          <form action={updateFormAction} className="space-y-3">
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="lessonId" value={lesson.id} />
            <Notice state={updateState} />
            <Field>
              <FieldLabel htmlFor={`lesson-title-${lesson.id}`}>Lesson title</FieldLabel>
              <Input id={`lesson-title-${lesson.id}`} name="title" defaultValue={lesson.title} required />
            </Field>
            <LessonFields prefix={lesson.id} lesson={lesson} />
            <Button type="submit" size="sm" disabled={updating}>{updating ? "Saving…" : "Save lesson"}</Button>
          </form>

          {/* Prerequisites */}
          <form action={prereqFormAction} className="space-y-2 border-t border-border pt-3">
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="lessonId" value={lesson.id} />
            <Notice state={prereqState} />
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <FieldLabel htmlFor={`prereq-${lesson.id}`}>Requires completion of</FieldLabel>
                <select id={`prereq-${lesson.id}`} name="prerequisiteLessonId" defaultValue={lesson.prerequisiteIds[0] ?? ""} className="mt-1 h-9 w-64 rounded-md border border-border bg-background px-2 text-sm">
                  <option value="">No prerequisite</option>
                  {allLessonOptions.filter((o) => o.id !== lesson.id).map((o) => (
                    <option key={o.id} value={o.id}>{o.title}</option>
                  ))}
                </select>
              </div>
              <Button type="submit" size="sm" variant="outline" disabled={prereqPending}>
                {prereqPending ? "Saving…" : "Set prerequisite"}
              </Button>
              {lesson.prerequisiteIds.length > 0 ? (
                <Badge variant="outline" className="text-[10px]">
                  <Lock className="mr-1 size-3" aria-hidden="true" /> {lesson.prerequisiteIds.length} prerequisite{lesson.prerequisiteIds.length === 1 ? "" : "s"}
                </Badge>
              ) : null}
            </div>
          </form>

          {/* Attachments / resources */}
          <div className="space-y-3 border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Attachments &amp; resources</p>
            {lesson.attachments?.length ? (
              <ul className="space-y-2">
                {lesson.attachments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 rounded-md border border-border/70 bg-background px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate text-foreground">{a.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {a.url.startsWith("managed://") ? "Private managed upload" : a.url}
                      </p>
                    </div>
                    <form action={deleteAttachmentFormAction}>
                      <input type="hidden" name="attachmentId" value={a.id} />
                      <input type="hidden" name="courseId" value={courseId} />
                      <Button type="submit" variant="ghost" size="icon" className="size-7" aria-label={`Remove attachment ${a.title}`}>
                        <Trash2 className="size-3.5 text-destructive" />
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No attachments yet. Add a file/resource URL (PDF, doc, link).</p>
            )}
            <Notice state={deleteAttachmentState} />
            <form action={addAttachmentFormAction} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <input type="hidden" name="lessonId" value={lesson.id} />
              <input type="hidden" name="courseId" value={courseId} />
              <Field>
                <FieldLabel htmlFor={`att-title-${lesson.id}`}>Attachment title</FieldLabel>
                <Input id={`att-title-${lesson.id}`} name="title" placeholder="Worksheet PDF" />
              </Field>
              <Field>
                <FieldLabel htmlFor={`att-url-${lesson.id}`}>URL (https)</FieldLabel>
                <Input id={`att-url-${lesson.id}`} name="url" placeholder="https://…" />
              </Field>
              <Button type="submit" size="sm" variant="outline" disabled={addingAttachment}>{addingAttachment ? "Adding…" : "Add attachment"}</Button>
            </form>
            <Notice state={addAttachmentState} />
            <PrivateUploadForm lessonId={lesson.id} />
            <p className="text-[11px] text-muted-foreground">
              Uploaded files are stored privately and served only through access-checked lesson routes.
              External links must be public HTTPS URLs (max 10 MB per upload).
            </p>
          </div>

          {/* Quiz authoring */}
          <form action={quizFormAction} className="space-y-3 border-t border-border pt-3">
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="lessonId" value={lesson.id} />
            {lesson.quiz ? <input type="hidden" name="quizId" value={lesson.quiz.id} /> : null}
            <Notice state={quizState} />
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Assessment</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={`quiz-title-${lesson.id}`}>Quiz title</FieldLabel>
                <Input id={`quiz-title-${lesson.id}`} name="title" defaultValue={lesson.quiz?.title ?? `${lesson.title} — knowledge check`} required />
              </Field>
              <Field>
                <FieldLabel htmlFor={`quiz-pass-${lesson.id}`}>Passing score (%)</FieldLabel>
                <Input id={`quiz-pass-${lesson.id}`} name="passingScore" type="number" min={1} max={100} defaultValue={lesson.quiz?.passingScore ?? 70} />
              </Field>
              <Field>
                <FieldLabel htmlFor={`quiz-time-${lesson.id}`}>Time limit (min, optional)</FieldLabel>
                <Input id={`quiz-time-${lesson.id}`} name="timeLimitMinutes" type="number" min={1} max={240} defaultValue={lesson.quiz?.timeLimitMinutes ?? ""} />
              </Field>
              <Field>
                <FieldLabel htmlFor={`quiz-attempts-${lesson.id}`}>Attempt limit (optional)</FieldLabel>
                <Input id={`quiz-attempts-${lesson.id}`} name="attemptLimit" type="number" min={1} max={50} defaultValue={lesson.quiz?.attemptLimit ?? ""} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor={`quiz-instr-${lesson.id}`}>Instructions</FieldLabel>
              <Textarea id={`quiz-instr-${lesson.id}`} name="instructions" rows={2} defaultValue={lesson.quiz?.instructions ?? ""} />
            </Field>
            <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
              <label htmlFor={`quiz-rq-${lesson.id}`} className="flex items-center gap-2">
                <input id={`quiz-rq-${lesson.id}`} type="checkbox" name="randomizeQuestions" defaultChecked={lesson.quiz?.randomizeQuestions ?? false} className="size-4 accent-primary" /> randomize questions
              </label>
              <label htmlFor={`quiz-ro-${lesson.id}`} className="flex items-center gap-2">
                <input id={`quiz-ro-${lesson.id}`} type="checkbox" name="randomizeOptions" defaultChecked={lesson.quiz?.randomizeOptions ?? false} className="size-4 accent-primary" /> randomize options
              </label>
              <label htmlFor={`quiz-show-${lesson.id}`} className="flex items-center gap-2">
                <input id={`quiz-show-${lesson.id}`} type="checkbox" name="showCorrectAnswers" defaultChecked={lesson.quiz?.showCorrectAnswers ?? false} className="size-4 accent-primary" /> show correct answers after grading
              </label>
              <label htmlFor={`quiz-pub-${lesson.id}`} className="flex items-center gap-2">
                <input id={`quiz-pub-${lesson.id}`} type="checkbox" name="published" defaultChecked={lesson.quiz?.published ?? false} className="size-4 accent-primary" /> published
              </label>
            </div>
            <Button type="submit" size="sm" variant="outline" disabled={quizPending}>
              {quizPending ? "Saving…" : lesson.quiz ? "Save assessment" : "Create assessment"}
            </Button>
          </form>

          {lesson.quiz?.questions?.length ? (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Questions ({lesson.quiz.questions.length})</p>
              {lesson.quiz.questions.map((q, idx) => (
                <div key={q.id} className="flex items-start justify-between gap-3 rounded-md border border-border/70 bg-background px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm text-foreground"><span className="text-muted-foreground">{idx + 1}.</span> {q.prompt}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{q.type.replaceAll("_", " ").toLowerCase()} · {q.points} pt{q.points === 1 ? "" : "s"}{q.options?.length ? ` · ${q.options.length} options` : ""}</p>
                  </div>
                  <form action={deleteQuestionFormAction}>
                    <input type="hidden" name="questionId" value={q.id} />
                    <input type="hidden" name="courseId" value={courseId} />
                    <Button type="submit" variant="ghost" size="icon" className="size-7" aria-label={`Delete question ${idx + 1}`}>
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </form>
                </div>
              ))}
              <Notice state={deleteQuestionState} />
            </div>
          ) : null}

          {lesson.quiz ? (
            <form action={questionFormAction} className="space-y-3 border-t border-border pt-3">
              <input type="hidden" name="quizId" value={lesson.quiz.id} />
              <input type="hidden" name="courseId" value={courseId} />
              <Notice state={questionState} />
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Add question</p>
              <div className="grid gap-3 sm:grid-cols-[10rem_1fr_6rem]">
                <Field>
                  <FieldLabel htmlFor={`q-type-${lesson.id}`}>Type</FieldLabel>
                  <select id={`q-type-${lesson.id}`} name="type" value={questionType} onChange={(e) => setQuestionType(e.target.value)} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
                    {["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER", "NUMERICAL"].map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </Field>
                <Field>
                  <FieldLabel htmlFor={`q-prompt-${lesson.id}`}>Prompt</FieldLabel>
                  <Input id={`q-prompt-${lesson.id}`} name="prompt" required />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`q-points-${lesson.id}`}>Points</FieldLabel>
                  <Input id={`q-points-${lesson.id}`} name="points" type="number" min={1} max={100} defaultValue={1} />
                </Field>
              </div>
              {["SINGLE_CHOICE", "MULTIPLE_CHOICE"].includes(questionType) ? (
                <div className="space-y-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input type="text" name={`optionText-${i}`} placeholder={`Option ${i + 1}`} className="h-9 flex-1 rounded-md border border-border bg-background px-3 text-sm" />
                      <label htmlFor={`q-opt-${lesson.id}-${i}`} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <input id={`q-opt-${lesson.id}-${i}`} type="checkbox" name={`optionCorrect-${i}`} className="size-4 accent-success" /> correct
                      </label>
                    </div>
                  ))}
                </div>
              ) : null}
              {questionType === "TRUE_FALSE" ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input type="text" name="optionText-0" defaultValue="True" className="h-9 flex-1 rounded-md border border-border bg-background px-3 text-sm" />
                    <label htmlFor={`q-tf0-${lesson.id}`} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <input id={`q-tf0-${lesson.id}`} type="checkbox" name="optionCorrect-0" className="size-4 accent-success" /> correct
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="text" name="optionText-1" defaultValue="False" className="h-9 flex-1 rounded-md border border-border bg-background px-3 text-sm" />
                    <label htmlFor={`q-tf1-${lesson.id}`} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <input id={`q-tf1-${lesson.id}`} type="checkbox" name="optionCorrect-1" className="size-4 accent-success" /> correct
                    </label>
                  </div>
                </div>
              ) : null}
              {questionType === "NUMERICAL" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor={`q-num-${lesson.id}`}>Expected answer</FieldLabel>
                    <Input id={`q-num-${lesson.id}`} name="numericAnswer" type="number" step="any" />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`q-tol-${lesson.id}`}>Tolerance (±)</FieldLabel>
                    <Input id={`q-tol-${lesson.id}`} name="numericTolerance" type="number" step="any" min={0} defaultValue={0} />
                  </Field>
                </div>
              ) : null}
              {questionType === "SHORT_ANSWER" ? (
                <Field>
                  <FieldLabel htmlFor={`q-notes-${lesson.id}`}>Grading notes for the instructor</FieldLabel>
                  <Textarea id={`q-notes-${lesson.id}`} name="gradingNotes" rows={2} />
                </Field>
              ) : null}
              <Field>
                <FieldLabel htmlFor={`q-expl-${lesson.id}`}>Explanation (shown when answer visibility allows)</FieldLabel>
                <Textarea id={`q-expl-${lesson.id}`} name="explanation" rows={2} />
              </Field>
              <Button type="submit" size="sm" variant="outline" disabled={questionPending}>
                {questionPending ? "Saving…" : "Add question"}
              </Button>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
