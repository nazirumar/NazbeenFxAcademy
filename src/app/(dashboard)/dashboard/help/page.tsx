import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";

const topics = [
  {
    title: "Getting started",
    body: "Create a free account, confirm your email (banner in the dashboard lets you resend the link), set a learning goal, and review the planned curriculum. Course enrollment opens when the course engine ships.",
  },
  {
    title: "Is anything paid right now?",
    body: "No. Paid tiers open together with the subscription system. There is no way to pay — and nothing to pay for — in this phase.",
  },
  {
    title: "Where does dashboard data come from?",
    body: "Only from your own account and actions. Empty widgets mean exactly that: no data exists yet. The platform never displays simulated progress or advertised results.",
  },
  {
    title: "Password and account access",
    body: "Use “Forgot password?” on the login page for a single-use reset link (valid 30 minutes). If email delivery is not configured on this deployment, the reset flow will say so honestly and you should contact your platform operator.",
  },
  {
    title: "What the academy will never do",
    body: "Sell signals, promise returns, or display unverifiable performance claims. If you ever see that behavior on a learning platform, treat it as a red flag.",
  },
] as const;

export default async function HelpPage() {
  await requireAuthenticatedUser("/dashboard/help");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Help"
        description="Short answers about how the academy works today."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Help" }]}
      />
      <div className="grid gap-4 md:grid-cols-2">
        {topics.map((topic) => (
          <Card key={topic.title}>
            <CardContent className="space-y-2 p-6">
              <h2 className="text-sm font-semibold text-foreground">{topic.title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{topic.body}</p>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardContent className="space-y-2 p-6">
            <h2 className="text-sm font-semibold text-foreground">More questions</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              The public{" "}
              <Link
                href="/#faq"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                FAQ
              </Link>{" "}
              covers product decisions, and the{" "}
              <Link
                href="/pricing"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                pricing page
              </Link>{" "}
              explains what each plan will include.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
