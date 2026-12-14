import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: "You are offline",
  robots: { index: false, follow: false },
};

/**
 * Offline fallback served by the service worker when the network is gone.
 * It lives outside the marketing shell so it has no dependency on the
 * database or the session — the precache copy keeps working with no network.
 */
export default async function OfflinePage() {
  // Nonce-based CSP (proxy) requires per-request rendering.
  await connection();
  return (
    <main className="flex min-h-svh items-center justify-center px-6 py-16">
      <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-8 text-center">
        <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">{SITE.name}</p>
        <h1 className="text-2xl font-semibold text-foreground">You are offline</h1>
        <p className="text-sm text-muted-foreground">
          This page is stored on your device, but the rest of the Academy needs a connection. Your saved
          work is not lost — reconnect and reload to continue.
        </p>
        <div className="flex justify-center">
          <Button asChild>
            <Link href="/dashboard">Try again</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
