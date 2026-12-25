/**
 * Safe template rendering (Phase 20).
 *
 * Pure module: no server-only imports, directly unit-testable. Admin-managed
 * templates may only interpolate an explicit allowlist of `{{variable}}`
 * tokens. Unknown tokens render empty, values are escaped in HTML output, and
 * no JavaScript, raw HTML or expression evaluation is ever performed.
 */

export const TEMPLATE_VARIABLES = {
  name: "Recipient name",
  email: "Recipient email",
  actionUrl: "Primary action URL",
  courseName: "Course name",
  planName: "Plan name",
  amount: "Formatted amount",
  announcementTitle: "Announcement title",
  announcementMessage: "Announcement message",
  summary: "Personalised learning summary",
  eventDetail: "Security event detail",
  unsubscribeUrl: "Optional email unsubscribe link",
} as const;

export type TemplateVariable = keyof typeof TEMPLATE_VARIABLES;
export type TemplateValues = Partial<Record<TemplateVariable, string | number | null | undefined>>;

const TOKEN_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function extractTemplateVariables(...texts: (string | null | undefined)[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    for (const match of text.matchAll(TOKEN_RE)) {
      const key = match[1];
      if (key) found.add(key);
    }
  }
  return [...found];
}

export function validateTemplateVariables(
  ...texts: (string | null | undefined)[]
): { ok: true } | { ok: false; unknown: string[] } {
  const allowed = new Set<string>(Object.keys(TEMPLATE_VARIABLES));
  const unknown = extractTemplateVariables(...texts).filter((name) => !allowed.has(name));
  return unknown.length === 0 ? { ok: true } : { ok: false, unknown };
}

export function renderTemplate(text: string, values: TemplateValues): string {
  return text.replace(TOKEN_RE, (_match, key: string) => {
    if (!(key in TEMPLATE_VARIABLES)) return "";
    const value = values[key as TemplateVariable];
    return value === null || value === undefined ? "" : String(value);
  });
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Renders escaped plain text into a minimal safe HTML wrapper. */
export function renderTemplateHtml(text: string, values: TemplateValues): string {
  const rendered = escapeHtml(renderTemplate(text, values));
  return `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#111">${rendered.replace(/\r?\n/g, "<br/>")}</div>`;
}
