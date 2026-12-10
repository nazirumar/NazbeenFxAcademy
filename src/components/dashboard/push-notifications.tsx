"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type PushState = "checking" | "unsupported" | "unconfigured" | "subscribed" | "unsubscribed" | "blocked";

interface PushNotificationsProps {
  /** True only when VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are set. */
  configured: boolean;
  /** VAPID public key, safe to expose to the browser. */
  publicKey: string | null;
  /** Number of devices currently registered for this account. */
  deviceCount: number;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    output[index] = raw.charCodeAt(index);
  }
  return output;
}

/**
 * Browser push subscription controls.
 *
 * Every state shown here is real: "not configured" means the deployment has no
 * VAPID keys, "unsupported" means the browser lacks Push/SW support, and test
 * results are the delivery counts returned by the server. In-app notifications
 * keep working regardless — push is only a mirror.
 */
export function PushNotifications({ configured, publicKey, deviceCount }: PushNotificationsProps) {
  const router = useRouter();
  const [state, setState] = useState<PushState>(configured ? "checking" : "unconfigured");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!configured) return;
    let cancelled = false;

    const check = async () => {
      if (
        typeof navigator === "undefined" ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        if (!cancelled) setState("unsupported");
        return;
      }
      let registration = await navigator.serviceWorker.getRegistration().catch(() => null);
      // The global registrar runs on window load, which can be after this
      // effect. Registering here is idempotent in production; in development no
      // worker is registered (cached chunks would fight HMR).
      if (!registration && process.env.NODE_ENV === "production") {
        registration = await navigator.serviceWorker
          .register("/sw.js", { scope: "/", updateViaCache: "none" })
          .catch(() => null);
      }
      if (!registration) {
        if (!cancelled) setState("unsupported");
        return;
      }
      const subscription = await registration.pushManager.getSubscription().catch(() => null);
      if (cancelled) return;
      if (subscription) setState("subscribed");
      else if (Notification.permission === "denied") setState("blocked");
      else setState("unsubscribed");
    };

    void check();
    return () => {
      cancelled = true;
    };
  }, [configured]);

  const subscribe = async () => {
    if (!publicKey) return;
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState("blocked");
        toast.error(
          permission === "denied"
            ? "Notifications are blocked for this site — allow them in your browser settings."
            : "Notification permission was not granted.",
        );
        return;
      }

      const registration =
        (await navigator.serviceWorker.getRegistration()) ??
        (await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }));
      await navigator.serviceWorker.ready;

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });
      const result = (await response.json()) as { ok: boolean; error?: { message: string } };
      if (!response.ok || !result.ok) {
        await subscription.unsubscribe().catch(() => undefined);
        toast.error(result.error?.message ?? "This device could not be registered for push.");
        return;
      }

      setState("subscribed");
      toast.success("This device will now receive push notifications.");
      router.refresh();
    } catch {
      toast.error("Push registration failed — your browser may require HTTPS and an installed app.");
    } finally {
      setBusy(false);
    }
  };

  const unsubscribe = async () => {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) {
        setState("unsubscribed");
        return;
      }
      const endpoint = subscription.endpoint;
      await subscription.unsubscribe().catch(() => undefined);
      const response = await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      if (!response.ok) {
        toast.error("The server could not remove this device; it will stop receiving pushes when the subscription expires.");
      } else {
        toast.success("This device will no longer receive push notifications.");
      }
      setState("unsubscribed");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/push/test", { method: "POST" });
      const result = (await response.json()) as {
        ok: boolean;
        data?: { sent: number; failed: number; removed: number; skipped: number };
        error?: { message: string };
      };
      if (!response.ok || !result.ok || !result.data) {
        toast.error(result.error?.message ?? "The test notification could not be sent.");
        return;
      }
      const { sent, failed, removed, skipped } = result.data;
      if (sent > 0) {
        toast.success(`Sent to ${sent} device(s).${failed ? ` ${failed} failed.` : ""}${removed ? ` ${removed} expired.` : ""}`);
      } else if (skipped > 0) {
        toast.error("Push is not configured on this deployment.");
      } else if (removed > 0) {
        toast.error("Every subscription had expired — subscribe this device again.");
        router.refresh();
      } else {
        toast.error("No subscribed device accepted the push. Subscribe this device first.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">Registered devices</span>
        <Badge variant={deviceCount > 0 ? "default" : "secondary"}>{deviceCount}</Badge>
        {state === "subscribed" ? <Badge variant="secondary">This device is subscribed</Badge> : null}
      </div>

      {state === "unconfigured" ? (
        <p className="text-xs text-muted-foreground">
          Web push is not configured on this deployment (no VAPID keys). In-app notifications continue to work
          normally — nothing here is simulated.
        </p>
      ) : null}

      {state === "unsupported" ? (
        <p className="text-xs text-muted-foreground">
          This browser does not expose service-worker push here. On iOS, add the app to your Home Screen first;
          on desktop, use a production build served over HTTPS.
        </p>
      ) : null}

      {state === "blocked" ? (
        <p className="text-xs text-muted-foreground">
          Notifications are blocked for this site in your browser settings. Allow them for this site, then
          reload this page.
        </p>
      ) : null}

      {state === "unsubscribed" ? (
        <p className="text-xs text-muted-foreground">
          This device is not subscribed. Push only mirrors notifications you already receive in the app.
        </p>
      ) : null}

      {state === "checking" ? <p className="text-xs text-muted-foreground">Checking this device…</p> : null}

      {configured && (state === "subscribed" || state === "unsubscribed" || state === "blocked") ? (
        <div className="flex flex-wrap gap-2">
          {state === "subscribed" ? (
            <>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void unsubscribe()}>
                Unsubscribe this device
              </Button>
              <Button type="button" size="sm" disabled={busy} onClick={() => void sendTest()}>
                Send test notification
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" disabled={busy || state === "blocked"} onClick={() => void subscribe()}>
              Enable push on this device
            </Button>
          )}
        </div>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Push respects your notification categories: muting learning reminders, course updates, announcements or
        community activity above also mutes those pushes. Security, payment and subscription alerts are always
        delivered to subscribed devices.
      </p>
    </div>
  );
}
