"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Download, Link2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

type CopyState = "idle" | "copied" | "error";

/**
 * Share actions for a certificate. The PDF is generated server-side from the
 * stored certificate record; this component only links to it and copies the
 * public verification URL. There is no client-side PDF assembly.
 */
export function CertificateActions({
  verificationId,
  courseTitle,
  showDownload = true,
}: {
  verificationId: string;
  courseTitle: string;
  showDownload?: boolean;
}) {
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function verificationUrl(): string {
    return `${window.location.origin}/verify/${verificationId}`;
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(verificationUrl());
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopyState("idle"), 2500);
  }

  async function share() {
    const url = verificationUrl();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${courseTitle} — Nazbeen Academy certificate`,
          text: `Verify my Nazbeen Academy certificate: ${courseTitle}`,
          url,
        });
        return;
      } catch (error) {
        // The user dismissed the share sheet — not an error worth reporting.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyLink();
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {showDownload ? (
          <Button size="sm" asChild>
            <a href={`/api/certificates/${verificationId}`}>
              <Download className="size-3.5" aria-hidden="true" />
              Download PDF
            </a>
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="outline" onClick={copyLink}>
          {copyState === "copied" ? (
            <Check className="size-3.5" aria-hidden="true" />
          ) : (
            <Link2 className="size-3.5" aria-hidden="true" />
          )}
          {copyState === "copied" ? "Link copied" : "Copy link"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={share}>
          <Share2 className="size-3.5" aria-hidden="true" />
          Share
        </Button>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {copyState === "copied"
          ? "Verification link copied to the clipboard."
          : copyState === "error"
            ? "Could not copy automatically — copy the address bar URL instead."
            : "The PDF includes a QR code that opens this public verification page."}
      </p>
    </div>
  );
}
