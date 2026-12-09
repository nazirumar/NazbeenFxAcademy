import Link from "next/link";
import { CircleCheck, CircleX, Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { verifyAndProcessPayment } from "@/modules/billing/service";
import { formatMinor } from "@/modules/billing/money";
import { db } from "@/lib/db";

export const metadata = { title: "Payment status — Nazbeen Academy" };

/**
 * Provider return page. A redirect here is NOT proof of payment — the server
 * re-verifies the transaction with the provider before showing the outcome.
 */
export default async function CheckoutReturnPage(props: PageProps<"/checkout/[planSlug]/return">) {
  const user = await requireAuthenticatedUser("/dashboard/billing");
  const { planSlug } = await props.params;
  const searchParams = await props.searchParams;
  const reference =
    typeof searchParams.reference === "string" ? searchParams.reference.slice(0, 100) : "";

  const payment = reference
    ? await db.payment.findUnique({
        where: { reference },
        select: { id: true, userId: true, planId: true },
      })
    : null;

  if (!payment || payment.userId !== user.id) {
    return (
      <StatusShell>
        <CircleX className="mx-auto size-8 text-destructive" aria-hidden="true" />
        <h1 className="text-lg font-semibold text-foreground">Payment session not found</h1>
        <p className="text-sm text-muted-foreground">
          We could not match this return to a checkout session for your account. If you completed a
          payment, check Billing history — webhook reconciliation will record it.
        </p>
        <Button asChild size="sm">
          <Link href="/dashboard/billing">Go to billing</Link>
        </Button>
      </StatusShell>
    );
  }

  const result = await verifyAndProcessPayment(user.id, reference);
  const plan = payment.planId
    ? await db.membershipPlan.findUnique({
        where: { id: payment.planId },
        select: { name: true, currency: true, amountMinor: true },
      })
    : null;

  return (
    <StatusShell>
      {result.ok && result.data.status === "SUCCESS" && result.data.giftSent ? (
        <>
          <CircleCheck className="mx-auto size-8 text-success" aria-hidden="true" />
          <h1 className="text-lg font-semibold text-foreground">Gift ready to share</h1>
          <p className="text-sm text-muted-foreground">{result.data.message}</p>
          {result.data.giftRecipient ? (
            <p className="text-sm text-foreground">
              Recipient: <span className="font-medium">{result.data.giftRecipient}</span>
            </p>
          ) : null}
          {result.data.giftCode ? (
            <Badge variant="secondary" className="font-mono">
              {result.data.giftCode}
            </Badge>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {result.data.giftEmailDelivered
              ? "We emailed the recipient their redemption link."
              : "Email delivery is not configured in this environment — share the gift page link with the recipient yourself."}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {result.data.giftCode ? (
              <Button size="sm" asChild>
                <Link href={`/gift/${result.data.giftCode}`}>Open gift page</Link>
              </Button>
            ) : null}
            <Button size="sm" variant="outline" asChild>
              <Link href="/dashboard/billing">View billing</Link>
            </Button>
          </div>
        </>
      ) : result.ok && result.data.status === "SUCCESS" && result.data.activated ? (
        <>
          <CircleCheck className="mx-auto size-8 text-success" aria-hidden="true" />
          <h1 className="text-lg font-semibold text-foreground">
            Payment verified — membership active
          </h1>
          <p className="text-sm text-muted-foreground">{result.data.message}</p>
          {plan ? (
            <Badge
              variant="secondary"
              className="bg-success/15 text-success ring-1 ring-success/30"
            >
              {plan.name} · {formatMinor(plan.amountMinor, plan.currency)}
            </Badge>
          ) : null}
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" asChild>
              <Link href="/dashboard/billing">View billing</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/dashboard/learning">Start learning</Link>
            </Button>
          </div>
        </>
      ) : result.ok && result.data.status === "FAILED" ? (
        <>
          <CircleX className="mx-auto size-8 text-destructive" aria-hidden="true" />
          <h1 className="text-lg font-semibold text-foreground">Payment not completed</h1>
          <p className="text-sm text-muted-foreground">{result.data.message}</p>
          <Button size="sm" asChild>
            <Link href="/pricing">Back to pricing</Link>
          </Button>
        </>
      ) : (
        <>
          <Clock className="mx-auto size-8 text-warning" aria-hidden="true" />
          <h1 className="text-lg font-semibold text-foreground">Payment pending verification</h1>
          <p className="text-sm text-muted-foreground">
            {result.ok ? result.data.message : "Verification is unavailable right now."}
          </p>
          <p className="text-xs text-muted-foreground">
            The provider webhook or a later verification will confirm the outcome — this page is not
            treated as proof of payment.
          </p>
          <Button size="sm" asChild>
            <Link href="/dashboard/billing">Check billing status</Link>
          </Button>
        </>
      )}
      <p className="pt-2 text-xs text-muted-foreground">
        Session reference: <span className="font-mono">{reference || planSlug}</span>
      </p>
    </StatusShell>
  );
}

function StatusShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <Card>
        <CardContent className="space-y-4 p-8 text-center">{children}</CardContent>
      </Card>
    </div>
  );
}
