import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, CircleDashed, CircleX, Gift, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { GiftRedeemForm } from "@/components/billing/gift-redeem-form";
import { getCurrentUser } from "@/lib/authorization";
import { getGiftByCode, maskEmail } from "@/modules/billing/gifts";

export const metadata = { title: "Gift membership — Nazbeen Academy" };

const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

/**
 * Gift redemption page. Publicly visible only in masked form (recipient email
 * is partially hidden); claiming the gift additionally requires being signed
 * in with the recipient's address.
 */
export default async function GiftPage(props: PageProps<"/gift/[code]">) {
  const { code } = await props.params;
  const [gift, user] = await Promise.all([getGiftByCode(code), getCurrentUser()]);
  if (!gift) notFound();

  const callbackUrl = `/gift/${encodeURIComponent(gift.code)}`;
  const signedInMatches =
    Boolean(user?.email) &&
    user!.email!.trim().toLowerCase() === gift.recipientEmail.trim().toLowerCase();

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <PageHeader
        title="A gift membership"
        description="Memberships start when the recipient redeems the gift — the buyer's own account is not activated by this purchase."
        crumbs={[{ label: "Pricing", href: "/pricing" }, { label: "Gift" }]}
      />

      <Card>
        <CardContent className="space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
                <Gift className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-base font-semibold text-foreground">{gift.planName}</p>
                <p className="text-xs text-muted-foreground">
                  {gift.planInterval === "ONE_TIME"
                    ? "One-time membership"
                    : `Billed ${gift.planInterval.toLowerCase()} plan`}
                </p>
              </div>
            </div>
            <Badge variant={gift.status === "PAID" ? "secondary" : "outline"}>{gift.status}</Badge>
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs tracking-wide text-muted-foreground uppercase">From</dt>
              <dd className="text-foreground">
                {gift.purchaserName?.trim() || "A Nazbeen Academy member"}
              </dd>
            </div>
            <div>
              <dt className="text-xs tracking-wide text-muted-foreground uppercase">For</dt>
              <dd className="text-foreground">
                {gift.recipientName?.trim() ? `${gift.recipientName} · ` : ""}
                {maskEmail(gift.recipientEmail)}
              </dd>
            </div>
            <div>
              <dt className="text-xs tracking-wide text-muted-foreground uppercase">Redeem by</dt>
              <dd className="text-foreground">{dateFormatter.format(gift.expiresAt)}</dd>
            </div>
            <div>
              <dt className="text-xs tracking-wide text-muted-foreground uppercase">Code</dt>
              <dd className="font-mono text-foreground">{gift.code}</dd>
            </div>
          </dl>

          {gift.message ? (
            <blockquote className="rounded-lg border border-border bg-secondary/30 px-4 py-3 text-sm text-foreground">
              “{gift.message}”
            </blockquote>
          ) : null}

          {gift.status === "REDEEMED" ? (
            <div className="flex items-start gap-2 rounded-lg border border-border px-4 py-3 text-sm text-foreground">
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
              <div>
                <p className="font-medium">This gift has been redeemed.</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {gift.redeemedAt ? `Redeemed on ${dateFormatter.format(gift.redeemedAt)}. ` : ""}
                  Only one membership can be claimed per gift.
                </p>
              </div>
            </div>
          ) : gift.status === "EXPIRED" ? (
            <div className="flex items-start gap-2 rounded-lg border border-border px-4 py-3 text-sm text-foreground">
              <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
              <p>This gift was not redeemed before its deadline and has expired.</p>
            </div>
          ) : gift.status === "REFUNDED" ? (
            <div className="flex items-start gap-2 rounded-lg border border-border px-4 py-3 text-sm text-foreground">
              <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
              <p>This gift was refunded to the buyer and can no longer be redeemed.</p>
            </div>
          ) : gift.status === "PENDING" ? (
            <div className="flex items-start gap-2 rounded-lg border border-border px-4 py-3 text-sm text-foreground">
              <CircleDashed
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <p>The payment for this gift has not been verified yet. Check back shortly.</p>
            </div>
          ) : !user ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Sign in — or create a free account — with the email address this gift was sent to,
                then redeem it here.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link href={`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`}>
                    Sign in to redeem
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/register">Create an account</Link>
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                After creating an account with the recipient&apos;s email, reopen the link from the
                gift email to redeem it.
              </p>
            </div>
          ) : !signedInMatches ? (
            <div className="flex items-start gap-2 rounded-lg border border-border px-4 py-3 text-sm text-foreground">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              <div>
                <p>
                  You are signed in as{" "}
                  <span className="font-medium">{maskEmail(user.email ?? "")}</span>, but this gift
                  belongs to a different address.
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Sign in with the recipient&apos;s email to redeem it.
                </p>
                <Button size="sm" variant="outline" className="mt-2" asChild>
                  <Link href={`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`}>
                    Use another account
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <GiftRedeemForm code={gift.code} />
          )}

          <p className="text-xs text-muted-foreground">
            Gift purchases are verified server-side before they become redeemable. This page never
            shows the recipient&apos;s full email address to visitors.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
