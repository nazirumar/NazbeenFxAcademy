"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMinor } from "@/modules/billing/money";

interface AppliedCoupon {
  code: string;
  description: string | null;
  discountMinor: number;
  totalMinor: number;
}

/**
 * Starts checkout: POSTs to the server route, which resolves the plan price,
 * any discount code and gift intent server-side, then returns the Paystack
 * authorization URL. The browser never sends or computes amounts.
 */
export function CheckoutSummary({
  planSlug,
  currency,
  listAmountMinor,
  recurring,
  couponPrefill,
  giftDefault = false,
}: {
  planSlug: string;
  currency: string;
  listAmountMinor: number;
  recurring: boolean;
  couponPrefill?: string;
  giftDefault?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [applying, setApplying] = useState(false);
  const [couponInput, setCouponInput] = useState(couponPrefill ?? "");
  const [coupon, setCoupon] = useState<AppliedCoupon | null>(null);
  const [giftMode, setGiftMode] = useState(giftDefault);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [giftMessage, setGiftMessage] = useState("");

  const totalMinor = coupon?.totalMinor ?? listAmountMinor;

  async function applyCoupon(): Promise<void> {
    const code = couponInput.trim();
    if (!code) {
      toast.error("Enter a discount code first.");
      return;
    }
    setApplying(true);
    try {
      const response = await fetch("/api/billing/coupon-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planSlug, code }),
      });
      const body = (await response.json()) as {
        ok: boolean;
        data?: AppliedCoupon & { currency: string };
        error?: { message: string };
      };
      if (body.ok && body.data) {
        setCoupon({
          code: body.data.code,
          description: body.data.description,
          discountMinor: body.data.discountMinor,
          totalMinor: body.data.totalMinor,
        });
        toast.success(`Code ${body.data.code} applied.`);
        return;
      }
      setCoupon(null);
      toast.error(body.error?.message ?? "That code could not be applied.");
    } catch {
      toast.error("The code could not be checked — try again.");
    } finally {
      setApplying(false);
    }
  }

  function start(): void {
    if (giftMode && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail.trim())) {
      toast.error("Enter the gift recipient's email address.");
      return;
    }
    startTransition(async () => {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planSlug,
          couponCode: coupon?.code,
          gift: giftMode
            ? {
                recipientEmail: recipientEmail.trim(),
                recipientName: recipientName.trim() || undefined,
                message: giftMessage.trim() || undefined,
              }
            : undefined,
        }),
      });
      const body = (await response.json()) as {
        ok: boolean;
        data?: { authorizationUrl: string | null; message?: string };
        error?: { message: string };
      };
      if (body.ok && body.data?.authorizationUrl) {
        window.location.href = body.data.authorizationUrl;
        return;
      }
      if (body.ok) {
        toast(body.data?.message ?? "Checkout is not available right now.");
        return;
      }
      toast.error(body.error?.message ?? "Checkout could not be started.");
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5 rounded-lg border border-border bg-secondary/30 px-4 py-3 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">Plan price</span>
          <span className="text-foreground tabular-nums">
            {formatMinor(listAmountMinor, currency)}
          </span>
        </div>
        {coupon ? (
          <div className="flex items-center justify-between gap-3 text-success">
            <span>
              Discount <span className="font-mono text-xs">{coupon.code}</span>
            </span>
            <span className="tabular-nums">−{formatMinor(coupon.discountMinor, currency)}</span>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-3 border-t border-border pt-1.5 font-semibold">
          <span className="text-foreground">Total</span>
          <span className="text-foreground tabular-nums">{formatMinor(totalMinor, currency)}</span>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="coupon-code">Discount code</Label>
        <div className="flex gap-2">
          <Input
            id="coupon-code"
            value={couponInput}
            onChange={(event) => setCouponInput(event.target.value.toUpperCase())}
            placeholder="e.g. LAUNCH20"
            autoComplete="off"
            maxLength={32}
          />
          {coupon ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCoupon(null);
                setCouponInput("");
              }}
            >
              Remove
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={applyCoupon} disabled={applying}>
              {applying ? "Checking…" : "Apply"}
            </Button>
          )}
        </div>
        {coupon?.description ? (
          <p className="text-xs text-muted-foreground">{coupon.description}</p>
        ) : null}
      </div>

      <div className="space-y-3 rounded-lg border border-border px-4 py-3">
        <div className="flex items-start gap-2">
          <input
            id="gift-mode"
            type="checkbox"
            className="mt-1 size-4 rounded border-border"
            checked={giftMode}
            onChange={(event) => setGiftMode(event.target.checked)}
          />
          <div>
            <Label htmlFor="gift-mode">Buy as a gift</Label>
            <p className="text-xs text-muted-foreground">
              The recipient gets a redemption link by email. Membership starts when they redeem it
              from their own account.
            </p>
          </div>
        </div>
        {giftMode ? (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="space-y-2">
              <Label htmlFor="gift-recipient-email">Recipient email</Label>
              <Input
                id="gift-recipient-email"
                type="email"
                value={recipientEmail}
                onChange={(event) => setRecipientEmail(event.target.value)}
                placeholder="recipient@example.com"
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="gift-recipient-name">Recipient name (optional)</Label>
              <Input
                id="gift-recipient-name"
                value={recipientName}
                onChange={(event) => setRecipientName(event.target.value)}
                maxLength={80}
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="gift-message">Message (optional)</Label>
              <Textarea
                id="gift-message"
                value={giftMessage}
                onChange={(event) => setGiftMessage(event.target.value)}
                maxLength={500}
                rows={3}
              />
            </div>
          </div>
        ) : null}
      </div>

      <Button size="lg" className="w-full" onClick={start} disabled={pending}>
        {pending
          ? "Starting secure checkout…"
          : giftMode
            ? `Buy gift — ${formatMinor(totalMinor, currency)}`
            : `Pay ${formatMinor(totalMinor, currency)} with Paystack`}
      </Button>
      {recurring && !giftMode ? (
        <p className="text-xs text-muted-foreground">
          {coupon
            ? "This discounted period is a single charge. Renewal after it is manual at the plan's regular price from Billing."
            : "Recurring billing — renews automatically until cancelled. Cancel any time from Billing; access continues until the end of the paid period."}
        </p>
      ) : giftMode ? (
        <p className="text-xs text-muted-foreground">
          The recipient&apos;s membership starts when they redeem the gift. Renewal after that
          period is manual from Billing.
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Redirects to Paystack&apos;s secure checkout page.
      </p>
    </div>
  );
}
