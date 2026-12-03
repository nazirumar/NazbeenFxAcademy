import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";

/** Server-rendered Pro gate for AI tutor pages (Phase 05 pricing). */
export function TutorGate({ crumb }: { crumb: string }) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Forex Tutor"
        description="Learn the market. Master your process."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor", href: "/dashboard/tutor" }, { label: crumb }]}
      />
      <TutorNav />
      <EmptyState
        icon={GraduationCap}
        title="The AI tutor is part of the Pro plan"
        description="Your topic library, published courses and existing quizzes stay fully available. AI chat, quiz generation, flashcard generation, summaries and the roadmap unlock with Pro — enforced on the server, nothing simulated."
        action={
          <Button asChild>
            <Link href="/dashboard/billing">Open Billing</Link>
          </Button>
        }
      />
    </div>
  );
}
