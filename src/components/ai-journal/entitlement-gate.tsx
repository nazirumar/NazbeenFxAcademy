import Link from "next/link";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { AiJournalNav } from "@/components/ai-journal/ai-nav";

/** Shared server-rendered gate for Pro-restricted AI journal pages. */
export function AiJournalGate({ crumb }: { crumb: string }) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Journal Assistant"
        description="An evidence-based learning assistant over your own trading journal."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Journal", href: "/dashboard/ai-journal" }, { label: crumb }]}
      />
      <AiJournalNav />
      <EmptyState
        icon={Lock}
        title="The AI journal assistant is part of the Pro plan"
        description="Your journal, deterministic analytics, calendar and reviews remain fully available. The restriction is enforced on the server — nothing is simulated or faked here."
        note="Configure a subscription in Billing to unlock AI features."
        action={
          <Button asChild>
            <Link href="/dashboard/billing">Open Billing</Link>
          </Button>
        }
      />
    </div>
  );
}
