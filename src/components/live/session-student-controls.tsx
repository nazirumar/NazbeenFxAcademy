"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  cancelRegistrationAction, checkinAction, registerForSessionAction, submitFeedbackAction,
} from "@/modules/live/actions";

/** Register / cancel / waitlist controls (client). */
export function RegistrationButtons({
  sessionId,
  status,
  registrationOpen,
  canRegister,
}: {
  sessionId: string;
  status: "REGISTERED" | "WAITLISTED" | null;
  registrationOpen: boolean;
  canRegister: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const register = () => {
    startTransition(async () => {
      const result = await registerForSessionAction(sessionId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(
        result.data.status === "REGISTERED"
          ? "You have a seat — check the session page for joining instructions."
          : `Session full — you joined the waitlist${result.data.position ? ` (position ${result.data.position})` : ""}.`,
      );
      router.refresh();
    });
  };

  const cancel = () => {
    startTransition(async () => {
      const result = await cancelRegistrationAction(sessionId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Registration cancelled.");
      router.refresh();
    });
  };

  if (status === "REGISTERED") {
    return (
      <Button type="button" variant="outline" disabled={pending} onClick={cancel}>
        {pending ? "Cancelling…" : "Cancel registration"}
      </Button>
    );
  }
  if (status === "WAITLISTED") {
    return (
      <Button type="button" variant="outline" disabled={pending} onClick={cancel}>
        {pending ? "Leaving…" : "Leave waitlist"}
      </Button>
    );
  }
  if (!registrationOpen) {
    return <p className="text-sm text-muted-foreground">Registration is closed for this session.</p>;
  }
  return (
    <Button type="button" disabled={pending || !canRegister} onClick={register}>
      {pending ? "Registering…" : "Register for this session"}
    </Button>
  );
}

/** Join action — navigates to the access-checked join endpoint (URL never in page source). */
export function JoinButton({ sessionId, joinable, embeddable }: { sessionId: string; joinable: boolean; embeddable: boolean }) {
  const router = useRouter();
  if (!joinable) {
    return <p className="text-sm text-muted-foreground">Joining opens in the join window before the session starts.</p>;
  }
  return (
    <Button
      type="button"
      onClick={() => {
        router.push(`/api/live/sessions/${sessionId}/join`);
        if (embeddable) setTimeout(() => router.refresh(), 1500);
      }}
    >
      Join session now
    </Button>
  );
}

/** Student check-in with the instructor-issued code. */
export function CheckinForm({ sessionId }: { sessionId: string }) {
  const [pending, startTransition] = useTransition();
  const [code, setCode] = useState("");
  const router = useRouter();

  const submit = () => {
    startTransition(async () => {
      const result = await checkinAction({ sessionId, code });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success("Check-in recorded — you are marked as attended.");
      setCode("");
      router.refresh();
    });
  };

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label className="text-sm">
        <span className="mb-1 block text-muted-foreground">Check-in code (from the instructor)</span>
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          aria-label="Check-in code"
          className="w-28 rounded-md border border-border bg-background px-3 py-1.5 font-mono tracking-widest"
          placeholder="000000"
        />
      </label>
      <Button type="submit" size="sm" variant="secondary" disabled={pending || code.length !== 6}>
        {pending ? "Checking in…" : "Check in"}
      </Button>
    </form>
  );
}

/** Post-session feedback (1-5 ratings + suggestion; updatable once saved). */
export function FeedbackForm({
  sessionId,
  existing,
}: {
  sessionId: string;
  existing: { overall: number; clarity: number | null; instructorRating: number | null; suggestion: string | null } | null;
}) {
  const [pending, startTransition] = useTransition();
  const [overall, setOverall] = useState(existing?.overall ?? 0);
  const [clarity, setClarity] = useState(existing?.clarity ?? 0);
  const [instructor, setInstructor] = useState(existing?.instructorRating ?? 0);
  const [suggestion, setSuggestion] = useState(existing?.suggestion ?? "");
  const [saved, setSaved] = useState(existing !== null);
  const router = useRouter();

  const submit = () => {
    if (overall < 1 || overall > 5) return;
    startTransition(async () => {
      const result = await submitFeedbackAction({
        sessionId,
        overall,
        clarity: clarity >= 1 && clarity <= 5 ? clarity : null,
        instructorRating: instructor >= 1 && instructor <= 5 ? instructor : null,
        suggestion: suggestion.trim() || null,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(existing ? "Feedback updated." : "Feedback saved — thank you.");
      setSaved(true);
      router.refresh();
    });
  };

  const ratingPicker = (label: string, value: number, setter: (value: number) => void) => (
    <label className="text-sm">
      <span className="mb-1 block text-muted-foreground">{label}</span>
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((value_) => (
          <button
            key={value_}
            type="button"
            role="radio"
            aria-checked={value === value_}
            onClick={() => setter(value_)}
            className={`size-8 rounded-md border text-sm ${value === value_ ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}
          >
            {value_}
          </button>
        ))}
      </div>
    </label>
  );

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap gap-4">
        {ratingPicker("Overall session", overall, setOverall)}
        {ratingPicker("Content clarity", clarity, setClarity)}
        {ratingPicker("Instructor", instructor, setInstructor)}
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-muted-foreground">Topic suggestions / future session requests (optional)</span>
        <textarea
          value={suggestion}
          onChange={(event) => setSuggestion(event.target.value)}
          rows={2}
          maxLength={1000}
          aria-label="Suggestions"
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
      </label>
      <div className="flex items-center gap-3">
        <Button type="button" size="sm" disabled={pending || overall < 1} onClick={submit}>
          {pending ? "Saving…" : saved ? "Update feedback" : "Submit feedback"}
        </Button>
        {saved ? <span className="text-xs text-muted-foreground">Your feedback is visible only to you and the session staff.</span> : null}
      </div>
    </div>
  );
}
