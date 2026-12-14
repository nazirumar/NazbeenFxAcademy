import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ForgotPasswordForm } from "@/components/forms/forgot-password-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Reset password",
  description: "Reset your Nazbeen Academy account password.",
};

export default async function ForgotPasswordPage() {
  // Nonce-based CSP (proxy) requires per-request rendering so Next can stamp
  // the nonce onto this page's inline/bootstrap output.
  await connection();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Reset your password</CardTitle>
        <CardDescription>
          Enter your account email and we will send a single-use reset link (valid 30 minutes).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ForgotPasswordForm />
        <p className="border-t border-border pt-4 text-sm text-muted-foreground">
          Remembered it after all?{" "}
          <Link
            href="/login"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
