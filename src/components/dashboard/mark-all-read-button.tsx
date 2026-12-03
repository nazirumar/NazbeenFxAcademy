"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

/** Marks every unread notification read (POST /api/me/notifications/read-all). */
export function MarkAllReadButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending || busy}
      onClick={() => {
        startTransition(async () => {
          setBusy(true);
          try {
            const response = await fetch("/api/me/notifications/read-all", { method: "POST" });
            const body = (await response.json()) as { ok: boolean; data?: { updated: number } };
            if (body.ok) {
              toast.success(body.data?.updated ? `Marked ${body.data.updated} as read` : "Nothing unread");
              router.refresh();
            } else {
              toast.error("Could not mark notifications read");
            }
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      <CheckCheck className="size-3.5" aria-hidden="true" />
      Mark all read
    </Button>
  );
}
