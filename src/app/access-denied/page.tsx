import type { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Access denied",
  robots: { index: false, follow: false },
};

export default async function AccessDeniedPage() {
  // Nonce-based CSP (proxy) requires per-request rendering so Next can stamp
  // the nonce onto this page's inline/bootstrap output.
  await connection();
  return (
    <div className="flex min-h-svh items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <span className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlert className="size-5.5" aria-hidden="true" />
          </span>
          <CardTitle className="mt-2 text-lg">Access denied</CardTitle>
          <CardDescription>
            Your account does not have permission to view this area. If you believe this is wrong,
            contact your platform operator — authorization is decided on the server, so no browser
            setting or client state can change this outcome.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/dashboard">Back to your dashboard</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/">Go to the homepage</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
