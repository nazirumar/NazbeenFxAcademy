import Link from "next/link";
import { CmsNotConfigured } from "@/components/cms/cms-not-configured";
import { CreateCmsPageForm, ImportFaqButton, ImportMarketingPagesButtons } from "@/components/cms/cms-controls";
import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { hasPermission } from "@/modules/auth/roles";
import { isCmsEnabled, listCmsPages } from "@/modules/cms/service";

export const metadata = { title: "CMS pages — Admin" };

export default async function AdminCmsPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/cms");
  const header = (
    <PageHeader
      title="CMS pages"
      description="DB-backed public pages with typed content blocks, a reviewed publish workflow and an audited change history."
      crumbs={[{ label: "Admin", href: "/admin" }, { label: "CMS pages" }]}
    />
  );

  if (!(await isCmsEnabled())) {
    return (
      <div className="space-y-6">
        {header}
        <CmsNotConfigured />
      </div>
    );
  }

  const result = await listCmsPages(admin);
  if (!result.ok) {
    return (
      <div className="space-y-6">
        {header}
        <p className="text-sm text-muted-foreground">{result.message}</p>
      </div>
    );
  }

  const canManage = hasPermission(admin, "settings:manage");
  const hasFaqPage = result.data.some((page) => page.key === "faq");
  return (
    <div className="space-y-6">
      {header}
      {canManage ? (
        <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">
            Import reviewed static marketing content as editable drafts. Imports are one-time (no overwrite), never auto-published, and audited. Publishing a draft makes it the live CMS page at /pages/&lt;key&gt;; FAQ overrides /faq and Home overrides / when published.
          </p>
          <div className="flex flex-wrap gap-2">
            {!hasFaqPage ? <ImportFaqButton /> : null}
            <ImportMarketingPagesButtons />
          </div>
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="rounded-xl border border-border">
          {result.data.length === 0 ? (
            <p className="px-4 py-8 text-sm text-muted-foreground">No CMS pages yet. Create a draft to begin.</p>
          ) : (
            <ul>
              {result.data.map((page) => (
                <li key={page.key} className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3 last:border-b-0">
                  <div>
                    <Link href={`/admin/cms/${page.key}`} className="text-sm font-medium text-foreground hover:underline">
                      {page.title}
                    </Link>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">/pages/{page.key}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{page.status}</span>
                    <span>{page.blockCount} block(s)</span>
                    {page.status === "PUBLISHED" ? (
                      <Link href={page.key === "home" ? "/" : `/pages/${page.key}`} className="text-primary hover:underline">View</Link>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        {canManage ? (
          <div className="h-fit rounded-xl border border-border bg-surface p-5">
            <h2 className="text-sm font-semibold text-foreground">New page</h2>
            <div className="mt-3">
              <CreateCmsPageForm />
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">settings:manage (SUPER_ADMIN) is required to create or change pages — you have read-only access.</p>
        )}
      </div>
    </div>
  );
}
