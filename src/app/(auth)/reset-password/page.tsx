import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/forms/reset-password-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Set a new password",
  description: "Choose a new password for your Nazbeen Academy account.",
};

export default async function ResetPasswordPage(props: PageProps<"/reset-password">) {
  const searchParams = await props.searchParams;
  const token = typeof searchParams.token === "string" ? searchParams.token : "";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Set a new password</CardTitle>
        <CardDescription>
          Reset links are single-use and expire after 30 minutes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {token ? (
          <ResetPasswordForm token={token} />
        ) : (
          <p className="text-sm text-muted-foreground">
            This page needs a valid reset link. Request a new one from the{" "}
            <Link href="/forgot-password" className="font-medium text-primary underline-offset-4 hover:underline">
              forgot-password page
            </Link>
            .
          </p>
        )}
        <p className="border-t border-border pt-4 text-sm text-muted-foreground">
          Remembered it after all?{" "}
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
