import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { ensureCommunitySettings } from "@/modules/community/spaces";
import { renderCommunityMarkdown } from "@/modules/community/markdown";

const RULES: { title: string; body: string }[] = [
  {
    title: "Education only — never signals",
    body: "This community exists to learn the market and master your process. Do not post trade signals, entry calls, price predictions or profit claims. Asking how to size a position is fine; asking what to buy is not.",
  },
  {
    title: "Process over outcomes",
    body: "Discuss reasoning, risk and reviews — not results bragging. Screenshots of profits invite the wrong behavior; process lessons help everyone.",
  },
  {
    title: "Respect people",
    body: "No harassment, personal attacks or abusive content. Disagree with ideas, not people. Harassment reports are acted on.",
  },
  {
    title: "No misleading financial claims",
    body: "No guaranteed-return claims, no 'secret methods', no solicitation. Trading involves substantial risk of loss; anything presented as a certainty will be removed.",
  },
  {
    title: "Privacy first",
    body: "Never post personal data — yours or anyone else's. Do not share account numbers, broker credentials or other members' information. Privacy violations are removed and reported.",
  },
  {
    title: "Contested concepts stay contested",
    body: "SMC/ICT/CRT ideas are widely-taught interpretations, not established financial facts. Present them as frameworks you are testing — they must not be stated as guarantees.",
  },
  {
    title: "Use the report system",
    body: "If something breaks these rules, report it instead of fighting in the thread. Moderators review every report; serious cases lead to suspensions or community bans.",
  },
  {
    title: "Moderators have the final word",
    body: "Moderators can remove content, pin and lock discussions, warn members and suspend community privileges. Every moderation action is recorded in the moderation history and the platform audit log.",
  },
];

/** Community guidelines — the moderation policy in plain language. */
export default async function CommunityGuidelinesPage() {
  await requireAuthenticatedUser("/community/guidelines");
  const settings = await ensureCommunitySettings();
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <PageHeader
        title="Community guidelines"
        description="How we learn together: education over hype, process over outcome, respect over ego."
        crumbs={[{ label: "Home", href: "/" }, { label: "Community", href: "/community" }, { label: "Guidelines" }]}
      />
      <CommunityNav active="/community/guidelines" />

      {settings.guidelinesMd ? (
        <section className="rounded-xl border border-primary/40 bg-primary/5 p-4">
          <h2 className="text-base font-semibold">Academy-specific rules</h2>
          <div
            className="prose-sm mt-2 space-y-2 text-sm leading-relaxed [&_a]:text-primary [&_a]:underline [&_li]:ml-4 [&_li]:list-disc"
            // Admin-authored markdown rendered + sanitized server-side.
            dangerouslySetInnerHTML={{ __html: renderCommunityMarkdown(settings.guidelinesMd) }}
          />
        </section>
      ) : null}

      <div className="space-y-4">
        {RULES.map((rule) => (
          <section key={rule.title} className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-base font-semibold">{rule.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{rule.body}</p>
          </section>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        Trading foreign exchange on margin carries a high level of risk and is not suitable for every investor.
        Nothing in this community is financial advice.
      </p>
    </div>
  );
}
