"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function UnsubscribeForm({ token, categories }: { token: string; categories: readonly string[] }) {
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit() {
    setStatus("submitting");
    try {
      const response = await fetch("/api/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, categories }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: { message?: string } };
      if (!payload.ok) throw new Error(payload.error?.message ?? "Could not save your preferences.");
      setStatus("success");
      setMessage("Your optional email preferences were updated. Transactional, billing, security and in-app notifications are unchanged.");
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Could not save your preferences.");
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        This link updates optional email categories only. Transactional, billing and security emails, plus in-app notifications, are unaffected.
      </p>
      <Button type="button" onClick={submit} disabled={status === "submitting" || status === "success"}>
        {status === "submitting" ? "Saving…" : status === "success" ? "Preferences updated" : "Confirm unsubscribe"}
      </Button>
      {message ? (
        <p className={`text-sm ${status === "error" ? "text-destructive" : "text-foreground"}`} role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
