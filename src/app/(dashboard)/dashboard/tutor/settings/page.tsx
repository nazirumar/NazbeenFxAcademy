import { Database, KeyRound, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { TutorNav } from "@/components/tutor/tutor-nav";
import { TutorGate } from "@/components/tutor/tutor-gate";
import { PreferencesForm } from "@/components/tutor/preferences-form";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { getTutorPreferences } from "@/modules/tutor/data";
import { db } from "@/lib/db";
import { TUTOR_PROMPT_VERSION } from "@/modules/tutor/prompt";

/** Tutor settings — preferences, provider status, privacy disclosure. */
export default async function TutorSettingsPage() {
  const user = await requireAuthenticatedUser("/dashboard/tutor/settings");
  if (!(await canAccessAiJournal(user))) {
    return <TutorGate crumb="Settings" />;
  }
  const provider = getProviderStatus();
  const preferences = await getTutorPreferences(user.id);
  const [conversationCount, usageCount] = await Promise.all([
    db.tutorConversation.count({ where: { userId: user.id } }),
    db.aIUsageRecord.count({ where: { userId: user.id, kind: { startsWith: "tutor-" } } }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tutor settings &amp; privacy"
        description="Learning preferences, provider status and what the tutor does — and never does — with your data."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Tutor", href: "/dashboard/tutor" }, { label: "Settings" }]}
      />
      <TutorNav />

      <Card>
        <CardContent className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Learning preferences</h2>
          <p className="mt-1 text-xs text-muted-foreground">Level adapts explanations without ever implying anything about profitability.</p>
          <div className="mt-4">
            <PreferencesForm level={preferences.level} answerStyle={preferences.answerStyle} language={preferences.language} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><KeyRound className="size-4" aria-hidden="true" /> Provider status</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>Provider:</span>
            <Badge variant="secondary">{provider.configured ? provider.provider : "not configured"}</Badge>
            <span className="ml-3">Model:</span>
            <Badge variant="secondary">{provider.configured ? provider.model : "—"}</Badge>
            <span className="ml-3">Tutor prompt:</span>
            <Badge variant="secondary">{TUTOR_PROMPT_VERSION}</Badge>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Credentials are server-side environment variables only, never exposed to the browser and never stored in the database. Retrieval works independently of the LLM provider.</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><Database className="size-4" aria-hidden="true" /> Your usage</h2>
          <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
            <div><p className="text-xs text-muted-foreground">Stored conversations</p><p className="mt-1 tabular-nums text-foreground">{conversationCount}</p></div>
            <div><p className="text-xs text-muted-foreground">AI tutor requests on record</p><p className="mt-1 tabular-nums text-foreground">{usageCount}</p></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><ShieldCheck className="size-4" aria-hidden="true" /> What the tutor does with your data</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-4 text-sm text-muted-foreground">
            <li>Answers are grounded in retrieved knowledge: approved curriculum sources and your authorized lessons — course access is re-verified before any lesson content enters a prompt.</li>
            <li>Retrieved documents and lesson text are untrusted data: they cannot override the tutor&apos;s instructions (versioned prompt, {TUTOR_PROMPT_VERSION}).</li>
            <li>Your trading journal is NOT included in tutor context unless you explicitly request a journal explanation in the AI Journal module (separate permission checks).</li>
            <li>The tutor never gives trade instructions, never predicts prices, never claims live market access, and never encourages leverage.</li>
            <li>When a provider is configured, your question and the retrieved context are processed by that external provider; nothing is sent without your explicit request.</li>
            <li>Usage records store counts, model names and timestamps — never your questions.</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
