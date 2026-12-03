import Link from "next/link";
import { Bot, BrainCircuit, Cpu, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { AiJournalNav } from "@/components/ai-journal/ai-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { canAccessAiJournal } from "@/modules/journal/access";
import { getProviderStatus } from "@/lib/ai/provider";
import { getUsageSnapshot, listConversations, listInsights } from "@/modules/ai-journal/data";

/** AI journal overview — truthful provider status + usage + entry points. */
export default async function AiJournalDashboardPage() {
  const user = await requireAuthenticatedUser("/dashboard/ai-journal");
  const entitled = await canAccessAiJournal(user);
  const provider = getProviderStatus();
  const usage = await getUsageSnapshot(user.id);
  const [conversations, insights] = await Promise.all([
    listConversations(user.id),
    entitled ? listInsights(user.id) : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Journal Assistant"
        description="An evidence-based learning assistant over YOUR journal — it reads deterministic metrics computed by the platform, never invents trades or statistics, and never gives trade instructions."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Journal" }]}
      />
      <AiJournalNav />

      {!entitled ? (
        <EmptyState
          icon={Bot}
          title="The AI journal assistant is part of the Pro plan"
          description="Your journal and deterministic analytics remain fully available. AI chat, insights, reviews, discipline coaching and strategy analysis unlock with the Pro plan — enforced on the server."
          action={<Button asChild><Link href="/dashboard/billing">Open Billing</Link></Button>}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="p-5">
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><Cpu className="size-4" aria-hidden="true" /> AI provider</p>
                <p className="mt-1 text-lg font-semibold text-foreground">{provider.configured ? `${provider.provider} · ${provider.model}` : "Not configured"}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {provider.configured
                    ? `Credentials: ${provider.apiKey} (server-side only). Responses state their data period and evidence.`
                    : "No AI provider is configured on this deployment — the journal and deterministic analytics keep working, and nothing is simulated."}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><BrainCircuit className="size-4" aria-hidden="true" /> Usage today</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                  {provider.configured ? `${usage.dailyRequestsUsed} / ${usage.dailyRequestLimit} requests` : "—"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {usage.monthlyTokenLimit ? `Monthly tokens: ${usage.monthlyTokensUsed.toLocaleString("en")} / ${usage.monthlyTokenLimit.toLocaleString("en")}` : "No monthly token cap configured"}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck className="size-4" aria-hidden="true" /> Privacy</p>
                <p className="mt-1 text-lg font-semibold text-foreground">Your data, your context</p>
                <p className="mt-1 text-xs text-muted-foreground">Only YOUR journal rows enter the AI context, minimized per question. See the AI settings page for the full disclosure.</p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardContent className="p-6">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-foreground">Recent conversations</h2>
                  <Button asChild size="sm"><Link href="/dashboard/ai-journal/chat">Open chat</Link></Button>
                </div>
                {conversations.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">No conversations yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {conversations.slice(0, 5).map((conversation) => (
                      <li key={conversation.id}>
                        <Link href={`/dashboard/ai-journal/chat?c=${conversation.id}`} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                          {conversation.title}
                        </Link>
                        <span className="ml-2 text-xs text-muted-foreground">{conversation.updatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-foreground">Latest insights</h2>
                  <Button asChild size="sm" variant="outline"><Link href="/dashboard/ai-journal/insights">View all</Link></Button>
                </div>
                {insights.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">No insights yet — insights are computed from your closed trades.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {insights.slice(0, 5).map((insight) => (
                      <li key={insight.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate text-foreground">{insight.title}</span>
                        <Badge variant="secondary">{insight.evidenceStrength.replace("_", " ").toLowerCase()}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
