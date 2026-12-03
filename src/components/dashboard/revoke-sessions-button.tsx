"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

/**
 * "Sign out everywhere" — bumps the account's sessionVersion, which
 * invalidates every JWT (this device included), then returns to login.
 */
export function RevokeSessionsButton() {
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
            const response = await fetch("/api/me/sessions", { method: "POST" });
            if (response.ok) {
              toast.info("All sessions were signed out");
              router.push("/login?signedOutAll=1");
            } else {
              toast.error("Could not revoke sessions");
            }
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      Sign out everywhere
    </Button>
  );
}
