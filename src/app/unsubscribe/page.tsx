import { UnsubscribeForm } from "@/components/communications/unsubscribe-form";
import { previewUnsubscribe } from "@/modules/communications/unsubscribe";

export const metadata = { title: "Email preferences — Nazbeen Academy" };

interface UnsubscribePageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function UnsubscribePage({ searchParams }: UnsubscribePageProps) {
  const { token = "" } = await searchParams;
  const payload = token ? previewUnsubscribe(token) : null;

  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-semibold">Manage optional email updates</h1>
      <div className="mt-4 rounded-xl border border-border bg-surface p-6">
        {payload ? (
          <UnsubscribeForm token={token} categories={payload.categories} />
        ) : (
          <p className="text-sm text-muted-foreground">
            This unsubscribe link is invalid or has expired. You can update your email preferences any time in Dashboard → Settings → Notifications.
          </p>
        )}
      </div>
    </main>
  );
}
