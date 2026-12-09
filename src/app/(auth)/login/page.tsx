import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { LoginForm } from "@/components/forms/login-form";
import { googleOAuthEnabled } from "@/lib/auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your Nazbeen Academy learning dashboard.",
};

type Notice = { tone: "info" | "success" | "error"; text: string };

/** Post-flow notices — each maps to a real completed flow, never a fake one. */
function noticesFor(searchParams: Record<string, string | string[] | undefined>): Notice[] {
  const notices: Notice[] = [];

  if (searchParams.registered === "1") {
    notices.push({
      tone: "success",
      text: "Registration complete — if the address you entered was new, the account is ready and a verification link was created. Sign in below to continue; you can resend verification from the dashboard banner.",
    });
  }
  if (searchParams.passwordReset === "1") {
    notices.push({
      tone: "success",
      text: "Your password was changed. All previous sessions were signed out — sign in with the new password.",
    });
  }
  if (searchParams.passwordChanged === "1") {
    notices.push({
      tone: "success",
      text: "Your password was updated. You were signed out everywhere for safety — sign in again with the new password.",
    });
  }
  if (searchParams.emailChanged === "1") {
    notices.push({
      tone: "success",
      text: "Your email address was updated. Sign in with the new address.",
    });
  }
  if (searchParams.signedOutAll === "1") {
    notices.push({
      tone: "info",
      text: "All sessions were signed out as requested. Sign in to start a new session.",
    });
  }
  if (searchParams.reason === "session") {
    notices.push({
      tone: "info",
      text: "Your session ended before that page loaded — it may have expired, the password may have changed, or the account was signed out elsewhere. Sign in again to carry on.",
    });
  }
  if (searchParams.error === "AccessDenied") {
    notices.push({
      tone: "error",
      text: "That account cannot sign in right now. If it was suspended, contact support.",
    });
  } else if (searchParams.error === "TwoFactorRequired") {
    notices.push({
      tone: "error",
      text: "Google sign-in is not available for this account because it has an authenticator app enrolled. Sign in with your email, password and 6-digit code instead.",
    });
  } else if (searchParams.error !== undefined) {
    notices.push({
      tone: "error",
      text: "Sign-in could not be completed. Please try again.",
    });
  }

  return notices;
}

const NOTICE_STYLES: Record<Notice["tone"], string> = {
  success: "border-primary/40 bg-primary/10 text-foreground",
  info: "border-border bg-muted/40 text-foreground",
  error: "border-destructive/40 bg-destructive/10 text-destructive",
};

export default async function LoginPage(props: PageProps<"/login">) {
  const searchParams = await props.searchParams;
  const notices = noticesFor(searchParams);
  const rawCallback = searchParams.callbackUrl;
  const callbackUrl =
    typeof rawCallback === "string" && rawCallback.startsWith("/") && !rawCallback.startsWith("//")
      ? rawCallback
      : undefined;

  // Development fallback: registration with no email transport appends the
  // verification token so it can be used locally. Production never receives
  // this parameter.
  const devVerify = typeof searchParams.devVerify === "string" ? searchParams.devVerify : undefined;
  const isDev = process.env.NODE_ENV !== "production";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Sign in</CardTitle>
        <CardDescription>Continue your learning and practice.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {notices.map((notice, index) => (
          <p
            key={index}
            role={notice.tone === "error" ? "alert" : "status"}
            className={cn(
              "flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
              NOTICE_STYLES[notice.tone],
            )}
          >
            {notice.tone === "error" ? (
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            ) : null}
            <span>{notice.text}</span>
          </p>
        ))}

        {isDev && devVerify ? (
          <p
            role="status"
            className="rounded-lg border border-dashed border-warning/50 bg-warning/10 px-3 py-2 text-xs text-foreground"
          >
            Development fallback (email delivery not configured):{" "}
            <Link
              href={`/verify-email?token=${encodeURIComponent(devVerify)}`}
              className="font-medium text-primary underline underline-offset-2"
            >
              open verification link
            </Link>
            . In production this link is emailed instead — it is never rendered in the UI.
          </p>
        ) : null}

        <LoginForm callbackUrl={callbackUrl} googleEnabled={googleOAuthEnabled} />
        <div className="flex flex-col gap-2 border-t border-border pt-4 text-sm">
          <p className="text-muted-foreground">
            New to the academy?{" "}
            <Link
              href="/register"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Create an account
            </Link>
          </p>
          <p className="text-muted-foreground">
            Forgot your password?{" "}
            <Link
              href="/forgot-password"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Reset it
            </Link>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
