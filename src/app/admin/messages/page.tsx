import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireMinimumRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { setContactMessageStatusAction } from "@/modules/contact/admin";

export const metadata: Metadata = { title: "Messages — Nazbeen Academy Admin" };

const EMAIL_STATUS: Record<string, { label: string; className: string }> = {
  delivered: {
    label: "emailed",
    className: "bg-success/15 text-success ring-1 ring-success/30",
  },
  failed: {
    label: "email failed",
    className: "bg-destructive/15 text-destructive ring-1 ring-destructive/30",
  },
  not_configured: {
    label: "no email alert",
    className: "bg-warning/15 text-warning ring-1 ring-warning/30",
  },
};

export default async function AdminMessagesPage() {
  await requireMinimumRole("ADMIN", "/admin/messages");

  const [messages, newCount] = await Promise.all([
    db.contactMessage.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 100,
      select: {
        id: true,
        name: true,
        email: true,
        subject: true,
        message: true,
        status: true,
        emailStatus: true,
        emailReason: true,
        createdAt: true,
        handledAt: true,
        handledBy: { select: { email: true } },
      },
    }),
    db.contactMessage.count({ where: { status: "NEW" } }),
  ]);

  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Every contact-form submission is stored here before any email attempt, so nothing is lost when email is unconfigured or failing."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Messages" }]}
      />

      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <Badge variant="secondary">{newCount} new</Badge>
        <span>
          {emailConfigured()
            ? "Email delivery is configured; alerts that failed are marked below."
            : "Email delivery is not configured — messages are stored here only."}
        </span>
      </div>

      {messages.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          No messages yet. Submissions from the public contact page appear here immediately.
        </p>
      ) : (
        <div className="space-y-3">
          {messages.map((message) => {
            const emailState = EMAIL_STATUS[message.emailStatus] ?? {
              label: message.emailStatus,
              className: "",
            };
            return (
              <article
                key={message.id}
                className="rounded-xl border border-border p-4 sm:p-5"
                aria-label={`Message from ${message.name}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-foreground">{message.subject}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {message.name} ·{" "}
                      <a
                        href={`mailto:${message.email}?subject=${encodeURIComponent(`Re: ${message.subject}`)}`}
                        className="text-primary underline-offset-4 hover:underline"
                      >
                        {message.email}
                      </a>{" "}
                      · {dateFormatter.format(message.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant="secondary"
                      className={
                        message.status === "NEW"
                          ? "bg-primary/15 text-primary ring-1 ring-primary/30"
                          : ""
                      }
                    >
                      {message.status}
                    </Badge>
                    <Badge variant="secondary" className={emailState.className}>
                      {emailState.label}
                    </Badge>
                    <form action={setContactMessageStatusAction}>
                      <input type="hidden" name="messageId" value={message.id} />
                      <input
                        type="hidden"
                        name="nextStatus"
                        value={message.status === "NEW" ? "HANDLED" : "NEW"}
                      />
                      <Button type="submit" size="sm" variant="outline">
                        {message.status === "NEW" ? "Mark handled" : "Reopen"}
                      </Button>
                    </form>
                  </div>
                </div>

                {message.emailReason ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Delivery note: {message.emailReason}
                  </p>
                ) : null}
                {message.handledAt && message.status === "HANDLED" ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Handled {dateFormatter.format(message.handledAt)}
                    {message.handledBy?.email ? ` by ${message.handledBy.email}` : ""}.
                  </p>
                ) : null}

                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-medium text-primary">
                    Read message
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                    {message.message}
                  </p>
                </details>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
