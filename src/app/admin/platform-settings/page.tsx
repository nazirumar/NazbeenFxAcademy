import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

/**
 * Read-only, non-secret runtime configuration. No credentials are ever
 * rendered — only presence flags and the log level.
 */
export default function AdminPlatformSettingsPage() {
  const settings = [
    { label: "Environment", value: process.env.NODE_ENV ?? "unknown" },
    { label: "Log level", value: process.env.LOG_LEVEL ?? "info" },
    {
      label: "Auth provider",
      value: "Auth.js v5 (credentials; OAuth prepared)",
    },
    {
      label: "Email transport",
      value: process.env.RESEND_API_KEY ? "Resend (key present)" : "not configured (no-op)",
    },
    {
      label: "Payments",
      value: process.env.PAYSTACK_SECRET_KEY
        ? "Paystack keys present (billing not implemented)"
        : "not configured (billing not implemented)",
    },
    {
      label: "Storage",
      value: process.env.STORAGE_BUCKET ? "object storage keys present" : "not configured",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Settings"
        description="Read-only runtime configuration for this deployment. Secrets are shown as presence flags only — never as values."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Platform Settings" }]}
      />
      <Card>
        <CardContent className="p-6">
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[12rem_1fr]">
            {settings.map((setting) => (
              <div key={setting.label} className="contents">
                <dt className="text-sm text-muted-foreground">{setting.label}</dt>
                <dd className="text-sm text-foreground">
                  <Badge variant="outline" className="font-normal">
                    {setting.value}
                  </Badge>
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Editable settings (feature flags, registration open/closed, community rules) arrive with
        their respective features so that every toggle has a real effect — no inert settings UI.
      </p>
    </div>
  );
}
