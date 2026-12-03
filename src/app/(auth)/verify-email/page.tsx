import type { Metadata } from "next";
import Link from "next/link";
import { VerifyEmailForm } from "@/components/forms/verify-email-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Verify your email",
  description: "Confirm your Nazbeen Academy email address.",
};

export default async function VerifyEmailPage(props: PageProps<"/verify-email">) {
  const searchParams = await props.searchParams;
  const token = typeof searchParams.token === "string" ? searchParams.token : "";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Confirm your email address</CardTitle>
        <CardDescription>
          Verification links are single-use and expire after 24 hours.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {token ? (
          <>
            <p className="text-sm text-muted-foreground">
              One click confirms this address for your account and unlocks sensitive account
              actions (email changes, account deletion).
            </p>
            <VerifyEmailForm token={token} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            This page needs a verification link. Sign in and use “Resend verification” in the
            dashboard banner to receive a new one.
          </p>
        )}
        <p className="border-t border-border pt-4 text-sm text-muted-foreground">
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Back to sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
