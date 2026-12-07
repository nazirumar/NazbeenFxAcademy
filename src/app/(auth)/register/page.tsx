import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "@/components/forms/register-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSettingValue } from "@/modules/admin/platform";

export const metadata: Metadata = {
  title: "Create account",
  description:
    "Create your free Nazbeen Academy account — structured Forex education, practice tools and honest review.",
};

// Registration can be closed by the operator at any time (Admin → Settings),
// so the page always reflects the current database value.
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const registrationOpen =
    (await getSettingValue("platform.registration_open").catch(() => "true")) !== "false";

  if (!registrationOpen) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Registration is closed</CardTitle>
          <CardDescription>
            New accounts are paused right now. Existing members can still sign in.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            If you already have an account, use the sign-in page. For anything else, send a message
            through the contact form and it will be recorded for the operator.
          </p>
          <p className="border-t border-border pt-4 text-sm text-muted-foreground">
            <Link
              href="/login"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Sign in
            </Link>
            {" · "}
            <Link
              href="/contact"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Contact
            </Link>
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Create your free account</CardTitle>
        <CardDescription>
          The Observer plan is free — no card required. Paid tiers subscribe through Paystack when
          you choose one.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <RegisterForm />
        <p className="border-t border-border pt-4 text-sm text-muted-foreground">
          Already have an account?{" "}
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
