import Link from "next/link";
import { Database, GraduationCap, MessagesSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getProviderStatus } from "@/lib/ai/provider";
import { db } from "@/lib/db";
import { TUTOR_PROMPT_VERSION } from "@/modules/tutor/prompt";

/** Admin tutor overview — knowledge stats, tutor usage, prompt version. */
export default async function AdminTutorPage() {
  const user = await requireAuthenticatedUser("/admin/tutor");
  void user;
  const provider = getProviderStatus();
  const [sourceCount, readyCount, pendingApprovalCount, failedCount, chunkCount, conversationCount, messageCount, usageRecords] = await Promise.all([
    db.knowledgeSource.count(),
    db.knowledgeSource.count({ where: { status: "READY" } }),
    db.knowledgeSource.count({ where: { approval: "PENDING_APPROVAL" } }),
    db.knowledgeSource.count({ where: { status: "FAILED" } }),
    db.knowledgeChunk.count(),
    db.tutorConversation.count(),
    db.tutorMessage.count(),
    db.aIUsageRecord.findMany({ where: { kind: { startsWith: "tutor-" } }, orderBy: { createdAt: "desc" }, take: 10, select: { kind: true, status: true, inputTokens: true, outputTokens: true, createdAt: true, user: { select: { name: true, email: true } } } }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Tutor administration"
        description="Knowledge base health, tutor usage and configuration. Student-facing features live under the dashboard tutor."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "AI Tutor" }]}
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Knowledge sources</p><p className="mt-1 text-xl font-semibold tabular-nums">{sourceCount}</p><p className="text-xs text-muted-foreground">{readyCount} READY · {pendingApprovalCount} pending approval · {failedCount} failed</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Indexed chunks</p><p className="mt-1 text-xl font-semibold tabular-nums">{chunkCount}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Tutor conversations / messages</p><p className="mt-1 text-xl font-semibold tabular-nums">{conversationCount} / {messageCount}</p></CardContent></Card>
        <Card><CardContent className="p-5"><p className="text-xs text-muted-foreground">Provider · prompt</p><p className="mt-1 text-sm font-semibold">{provider.configured ? `${provider.provider} · ${provider.model}` : "Not configured"}</p><Badge variant="secondary" className="mt-1">{TUTOR_PROMPT_VERSION}</Badge></CardContent></Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><Database className="size-4" aria-hidden="true" /> Knowledge management</h2>
            <p className="mt-2 text-sm text-muted-foreground">Register, approve, process and remove knowledge sources. Nothing is searchable until a source is APPROVED and processed to READY.</p>
            <Button asChild size="sm" className="mt-3"><Link href="/admin/tutor/knowledge">Open knowledge workspace</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><GraduationCap className="size-4" aria-hidden="true" /> Configuration</h2>
            <p className="mt-2 text-sm text-muted-foreground">Provider credentials are server-side env vars (AI_PROVIDER, AI_API_KEY, AI_BASE_URL, AI_MODEL, limits). Retrieval runs on Postgres native FTS + trigram — independent of the LLM provider.</p>
            <Button asChild size="sm" variant="outline" className="mt-3"><Link href="/admin/ai-settings">AI settings</Link></Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><MessagesSquare className="size-4" aria-hidden="true" /> Recent tutor usage</h2>
          {usageRecords.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No tutor AI usage recorded yet.</p>
          ) : (
            <ul className="mt-3 space-y-1.5 text-sm">
              {usageRecords.map((record, index) => (
                <li key={index} className="flex items-center justify-between gap-3 border-b border-border/60 pb-1.5 text-xs last:border-b-0">
                  <span>{record.user.name ?? record.user.email} · {record.kind.replace("tutor-", "")}</span>
                  <span className="tabular-nums text-muted-foreground">{record.inputTokens ?? 0} + {record.outputTokens ?? 0} tok · {record.status.toLowerCase()} · {record.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Usage rows never contain prompt content.</p>
        </CardContent>
      </Card>
    </div>
  );
}
