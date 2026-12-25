import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { EmailTemplateEditor, type TemplateEditorValues } from "@/components/communications/email-template-editor";
import { requireMinimumRole } from "@/lib/authorization";
import { emailConfigured } from "@/lib/email";
import { getEmailTemplate, listEmailTemplates } from "@/modules/communications/service";

export const metadata = { title: "Email templates — Admin" };

interface PageProps {
  searchParams: Promise<{ id?: string }>;
}

const emptyTemplate: TemplateEditorValues = {
  key: "",
  name: "",
  category: "transactional",
  subject: "",
  textBody: "",
  htmlBody: "",
  description: "",
  enabled: true,
  status: "ACTIVE",
  version: 0,
  lastTestedAt: null,
};

export default async function AdminEmailTemplatesPage({ searchParams }: PageProps) {
  const admin = await requireMinimumRole("ADMIN", "/admin/communications/email-templates");
  const { id } = await searchParams;
  const list = await listEmailTemplates(admin);
  if (!list.ok) return <div className="p-8 text-sm text-muted-foreground">{list.message}</div>;
  const selected = id ? await getEmailTemplate(admin, id) : null;
  const editorValues: TemplateEditorValues = selected?.ok
    ? {
        id: selected.data.id,
        key: selected.data.key,
        name: selected.data.name,
        category: selected.data.category,
        subject: selected.data.subject,
        textBody: selected.data.textBody,
        htmlBody: selected.data.htmlBody ?? "",
        description: selected.data.description ?? "",
        enabled: selected.data.enabled,
        status: selected.data.status,
        version: selected.data.version,
        lastTestedAt: selected.data.lastTestedAt?.toISOString() ?? null,
      }
    : emptyTemplate;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email templates"
        description="Manage allowlisted email templates. Only {{variable}} tokens from the supported set are rendered; HTML is escaped."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Communications", href: "/admin/communications" }, { label: "Email templates" }]}
      />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Templates ({list.data.length})</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr><th className="p-3">Name</th><th className="p-3">Key</th><th className="p-3">Category</th><th className="p-3">Status</th><th className="p-3">Version</th><th className="p-3">Enabled</th></tr>
            </thead>
            <tbody>
              {list.data.map((template) => (
                <tr key={template.id} className="border-t border-border">
                  <td className="p-3"><Link className="hover:text-primary" href={`/admin/communications/email-templates?id=${template.id}`}>{template.name}</Link>{template.system ? <Badge variant="outline" className="ml-2 text-[10px]">system</Badge> : null}</td>
                  <td className="p-3 font-mono text-xs">{template.key}</td>
                  <td className="p-3 text-xs">{template.category}</td>
                  <td className="p-3 text-xs">{template.status}</td>
                  <td className="p-3 text-xs">v{template.version}</td>
                  <td className="p-3 text-xs">{template.enabled ? "yes" : "no"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <EmailTemplateEditor key={editorValues.id ?? "new"} values={editorValues} emailConfigured={emailConfigured()} />
    </div>
  );
}
