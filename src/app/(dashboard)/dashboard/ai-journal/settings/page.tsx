import { Database, KeyRound, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { AiJournalNav } from "@/components/ai-journal/ai-nav";
import { AiJournalGate } from "@/components/ai-journal/entitlement-gate";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { getUsageSnapshot, listConversations } from "@/modules/ai-journal/data";

/** Privacy and AI settings — provider status (masked), usage, disclosures. */
export default async function AiSettingsPage() {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal/settings");
  if (!(await canAccessAiJournal(user))) {
    return <AiJournalGate crumb="Settings" />;
  }
  const provider = getProviderStatus();
  const usage = await getUsageSnapshot(user.id);
  const conversations = await listConversations(user.id);
  const messageCount = conversations.reduce((acc, conversation) => acc + conversation.messages.length, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI journal settings &amp; privacy"
        description="Provider configuration status, your usage, and what the AI assistant does — and never does — with your journal data."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Journal", href: "/dashboard/ai-journal" }, { label: "Settings" }]}
      />
      <AiJournalNav />

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><KeyRound className="size-4" aria-hidden="true" /> Provider status</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>Provider:</span>
            <Badge variant="secondary">{provider.configured ? provider.provider : "not configured"}</Badge>
            <span className="ml-3">Model:</span>
            <Badge variant="secondary">{provider.configured ? provider.model : "—"}</Badge>
            <span className="ml-3">API key:</span>
            <Badge variant="secondary">{provider.configured ? provider.apiKey : "not required"}</Badge>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Credentials live in server-side environment variables only (AI_PROVIDER, AI_API_KEY, AI_BASE_URL, AI_MODEL and limit variables in .env.example). They are never exposed to the browser, never stored in the database, and never appear in responses. Configuration changes are made by the deployment administrator, not here.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><Database className="size-4" aria-hidden="true" /> Your usage</h2>
          <div className="mt-3 grid gap-4 text-sm sm:grid-cols-3">
            <div><p className="text-xs text-muted-foreground">AI requests today</p><p className="mt-1 tabular-nums text-foreground">{usage.providerConfigured ? `${usage.dailyRequestsUsed} / ${usage.dailyRequestLimit}` : "—"}</p></div>
            <div><p className="text-xs text-muted-foreground">Monthly tokens</p><p className="mt-1 tabular-nums text-foreground">{usage.monthlyTokenLimit ? `${usage.monthlyTokensUsed.toLocaleString("en")} / ${usage.monthlyTokenLimit.toLocaleString("en")}` : "no cap configured"}</p></div>
            <div><p className="text-xs text-muted-foreground">Stored conversations / messages</p><p className="mt-1 tabular-nums text-foreground">{conversations.length} / {messageCount}</p></div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Token accounting never stores your prompts — only counts, model names, status and timestamps. You can clear every conversation from the chat page.</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><ShieldCheck className="size-4" aria-hidden="true" /> What the assistant does with your data</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-4 text-sm text-muted-foreground">
            <li>Context is built ONLY from your own journal rows, computed by deterministic Phase 07 engines — the model receives compact metrics, never your full database record.</li>
            <li>Data minimization: notes/emotions are included only when needed for the question; account names, broker names, credentials and payment data never leave the server.</li>
            <li>Journal text is treated as untrusted data — it cannot override the assistant&apos;s instructions (versioned system prompt, v2026-12-v1).</li>
            <li>When a provider is configured, your selected journal context is processed by that external provider. Nothing is sent without an explicit question or review you requested.</li>
            <li>The assistant never gives trade instructions, never predicts prices, never claims live market data, and never suggests increasing risk to recover losses.</li>
            <li>With no provider configured, AI responses are never simulated — deterministic insights and journal analytics keep working.</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
