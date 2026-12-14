import Link from "next/link";
import { Compass } from "lucide-react";
import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default async function NotFound() {
  // Nonce-based CSP (proxy) requires per-request rendering so Next can stamp
  // the nonce onto this page's inline/bootstrap output.
  await connection();
  return (
    <div className="flex min-h-svh items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md text-center">
        <CardHeader className="items-center">
          <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-primary/12 text-primary">
            <Compass className="size-5.5" aria-hidden="true" />
          </span>
          <CardTitle className="mt-2 text-lg">Page not found</CardTitle>
          <CardDescription>
            The page you are looking for does not exist or has moved. Nothing about your account was
            affected.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap justify-center gap-3">
          <Button asChild>
            <Link href="/">Homepage</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard">Dashboard</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
