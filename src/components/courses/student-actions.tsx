"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { enrollAction } from "@/modules/courses/actions";
import { idleFormState } from "@/types/actions";

/** Enrollment button — free courses enroll directly; premium checks Pro entitlement server-side. */
export function EnrollButton({ slug, premium }: { slug: string; premium: boolean }) {
  const [state, formAction, pending] = useActionState(enrollAction, idleFormState);

  if (premium) {
    return (
      <form action={formAction} className="space-y-2">
        <input type="hidden" name="slug" value={slug} />
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Checking access…" : "Enroll in this course"}
        </Button>
        {state.status === "error" && state.message ? (
          <p role="alert" className="text-xs text-destructive">
            {state.message}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          Premium course — an active Pro membership is required.{" "}
          <Link href="/pricing" className="font-medium text-primary underline-offset-4 hover:underline">
            See Pro pricing
          </Link>
          . Free preview lessons stay open without a subscription.
        </p>
      </form>
    );
  }

  return (
    <form
      action={formAction}
      onSubmit={() => {
        // The server action redirects on success; this only guards double clicks.
      }}
      className="space-y-2"
    >
      <input type="hidden" name="slug" value={slug} />
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Enrolling…" : "Enroll for free"}
      </Button>
      {state.status === "error" && state.message ? (
        <p role="alert" className="text-xs text-destructive">
          {state.message}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">No card required. Progress is saved to your account.</p>
    </form>
  );
}

/** Mark-complete button — posts to the access-checked API and refreshes. */
export function CompleteLessonButton({
  lessonId,
  completed,
}: {
  lessonId: string;
  completed: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  if (completed) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-3 py-1 text-xs font-medium text-success ring-1 ring-success/30">
        Completed
      </span>
    );
  }

  return (
    <Button
      size="sm"
      disabled={pending || busy}
      onClick={() => {
        startTransition(async () => {
          setBusy(true);
          try {
            const response = await fetch(`/api/lessons/${lessonId}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ lessonId }),
            });
            const body = (await response.json()) as {
              ok: boolean;
              error?: { message: string };
              data?: { courseProgress: number; courseCompleted: boolean; certificateIssued: boolean };
            };
            if (body.ok && body.data) {
              toast.success(
                body.data.courseCompleted
                  ? body.data.certificateIssued
                    ? "Course complete — certificate issued!"
                    : "Course complete!"
                  : `Lesson completed — ${body.data.courseProgress}% of the course`,
              );
              router.refresh();
            } else {
              toast.error(body.error?.message ?? "Could not mark the lesson complete");
            }
          } catch {
            toast.error("Could not mark the lesson complete — check your connection.");
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      {pending || busy ? "Saving…" : "Mark lesson complete"}
    </Button>
  );
}
