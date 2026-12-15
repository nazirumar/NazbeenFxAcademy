import Link from "next/link";

/** Truthful empty state while the additive CMS migration is not deployed/enabled. */
export function CmsNotConfigured() {
  return (
    <div className="rounded-xl border border-dashed border-border bg-surface p-6">
      <h2 className="text-sm font-semibold text-foreground">CMS is not configured on this deployment</h2>
      <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted-foreground">
        The CMS tables are created by an additive migration that has not been applied here, or the
        feature has not been enabled. No content routes query those tables until it is enabled.
      </p>
      <ol className="mt-4 list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
        <li>Deploy the additive CMS migration with <code className="font-mono">npm run db:deploy</code>.</li>
        <li>Enable <code className="font-mono">platform.cms_enabled</code> in Platform settings.</li>
      </ol>
      <Link href="/admin/settings" className="mt-4 inline-block text-xs font-medium text-primary hover:underline">
        Open platform settings →
      </Link>
    </div>
  );
}
