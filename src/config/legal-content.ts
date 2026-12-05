/**
 * Legal starter content (Phase 02).
 *
 * IMPORTANT: this copy is original starter content written for the product
 * as it exists today. It is NOT reviewed legal advice — every legal page
 * displays a visible banner stating that professional legal review is
 * required before public launch.
 */

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: readonly string[];
  list?: readonly string[];
}

export interface LegalDocument {
  slug: "terms" | "privacy" | "risk-disclosure";
  title: string;
  description: string;
  intro: string;
  sections: readonly LegalSection[];
}

export const LEGAL_DOCUMENTS: Record<"terms" | "privacy" | "risk-disclosure", LegalDocument> = {
  terms: {
    slug: "terms",
    title: "Terms of Service",
    description:
      "The terms governing use of the Nazbeen Academy platform: accounts, acceptable use, content ownership, and the education-only nature of the service.",
    intro:
      "These terms govern your use of the Nazbeen Academy platform. By creating an account you agree to them. This document is starter content and must be reviewed by a qualified legal professional before public launch.",
    sections: [
      {
        id: "service",
        heading: "1. The service",
        paragraphs: [
          "Nazbeen Academy provides educational content, learning tools and practice environments for foreign-exchange education. The platform is provided as-is while it is being built phase by phase, and individual features are labeled with their real availability state.",
          "The service is educational only. It is not financial, investment, legal or tax advice, and it does not provide trade signals, account management or any form of personalized recommendation.",
        ],
      },
      {
        id: "accounts",
        heading: "2. Accounts",
        paragraphs: [
          "You must provide accurate registration information and keep your credentials secure. You are responsible for activity that happens under your account. One person may maintain one account; automated account creation is prohibited.",
          "Accounts may be suspended or terminated for abuse, attempts to circumvent platform limits, harassment of other students, or violations of these terms.",
        ],
      },
      {
        id: "acceptable-use",
        heading: "3. Acceptable use",
        paragraphs: ["You agree not to:"],
        list: [
          "Use the platform for any unlawful purpose or to promote financial scams",
          "Scrape, resell, or redistribute platform content without written permission",
          "Attempt to access other users' data or platform internals",
          "Misrepresent platform content as personal trading results",
        ],
      },
      {
        id: "content",
        heading: "4. Content and ownership",
        paragraphs: [
          "Course materials, articles and tools are the property of Nazbeen Academy and are licensed to you for personal, non-commercial use. Your journal entries and account data remain yours.",
        ],
      },
      {
        id: "payments",
        heading: "5. Payments and subscriptions",
        paragraphs: [
          "Paid memberships are billed through Paystack; the applicable price, billing period, renewal and cancellation terms are shown on the pricing page and confirmed on Paystack's secure page before any charge occurs. Cancelling stops future renewals, and access continues until the end of the period already paid for.",
        ],
      },
      {
        id: "liability",
        heading: "6. Disclaimers and liability",
        paragraphs: [
          "Educational content is provided without warranty of any particular outcome. Trading foreign exchange carries a high risk of loss; the platform is not responsible for trading decisions or losses you incur in any market, live or simulated.",
          "To the maximum extent permitted by law, Nazbeen Academy's liability for any claim relating to the service is limited to the amount you paid the platform in the twelve months preceding the claim.",
        ],
      },
      {
        id: "changes",
        heading: "7. Changes to these terms",
        paragraphs: [
          "These terms may be updated as the platform evolves. Material changes will be announced on the site before taking effect. The version in force is the one published here.",
        ],
      },
    ],
  },
  privacy: {
    slug: "privacy",
    title: "Privacy Policy",
    description:
      "How Nazbeen Academy handles personal data: what is collected, why, how long it is kept, and the rights you have over it.",
    intro:
      "This policy explains what personal data the platform collects and why. It is starter content and must be reviewed by a qualified legal professional before public launch.",
    sections: [
      {
        id: "collected",
        heading: "1. What we collect",
        paragraphs: ["The platform collects the minimum data needed to run accounts:"],
        list: [
          "Account data: name, email address, hashed password (never plaintext), role and account status",
          "Profile data (optional): display name, bio, timezone, preferred language",
          "Usage data: essential security and error logs",
          "Contact form submissions: the name, email, subject and message you send",
        ],
      },
      {
        id: "why",
        heading: "2. Why we process it",
        paragraphs: [
          "To provide the account and learning features you use, to secure the platform against abuse, to respond to your inquiries, and to comply with legal obligations. We do not sell personal data, and there are no advertising trackers on the site.",
        ],
      },
      {
        id: "security",
        heading: "3. Security",
        paragraphs: [
          "Passwords are stored only as bcrypt hashes. Sessions use signed, HTTP-only cookies. Access to production data is restricted to the platform operator. Security measures are documented publicly in the platform's security documentation.",
        ],
      },
      {
        id: "retention",
        heading: "4. Retention",
        paragraphs: [
          "Account data is kept while your account is active. On account deletion, profile data is removed; essential security logs may be retained for a limited period as required for abuse prevention.",
        ],
      },
      {
        id: "rights",
        heading: "5. Your rights",
        paragraphs: [
          "You can request access to, correction of, or deletion of your personal data, and you can object to its processing. Most of this is self-service: delete your account from Dashboard → Settings, or use the contact page for other requests. You may also have rights under your local law (for example GDPR in the EU) — including the right to lodge a complaint with a supervisory authority.",
        ],
      },
      {
        id: "children",
        heading: "6. Children",
        paragraphs: [
          "The platform is not directed at people under 18, and accounts for minors are not permitted.",
        ],
      },
      {
        id: "changes",
        heading: "7. Changes to this policy",
        paragraphs: [
          "As features ship (payments, email, AI analysis), this policy will be updated before those features process new categories of data.",
        ],
      },
    ],
  },
  "risk-disclosure": {
    slug: "risk-disclosure",
    title: "Forex Risk Disclosure",
    description:
      "The risks of trading foreign exchange: leverage, drawdowns, the difference between education and advice, and why simulated results do not predict live performance.",
    intro:
      "This disclosure explains the material risks associated with foreign-exchange trading and the limits of trading education. It is starter content and must be reviewed by a qualified legal professional before public launch.",
    sections: [
      {
        id: "substantial-risk",
        heading: "1. Forex trading involves substantial risk",
        paragraphs: [
          "Trading foreign exchange on margin carries a high level of risk and is not suitable for every investor. The high degree of leverage can work against you as easily as for you. Before deciding to trade, you should carefully consider your objectives, experience level and appetite for risk. The possibility exists that you could sustain a loss of some or all of your deposited funds.",
          "Only risk money you can afford to lose entirely. Never fund trading with money you need for living expenses, and never borrow to trade.",
        ],
      },
      {
        id: "leverage",
        heading: "2. Leverage amplifies losses",
        paragraphs: [
          "Leverage lets you control positions much larger than your deposited capital. The same mechanism that multiplies gains multiplies losses, including losses that exceed what an unleveraged position would have produced. Position sizing and stop placement reduce — but do not remove — this exposure.",
        ],
      },
      {
        id: "not-advice",
        heading: "3. Education is not financial advice",
        paragraphs: [
          "Everything on this platform is educational. Nothing on the site constitutes financial, investment, legal or tax advice, a solicitation, or a recommendation to buy or sell any instrument. Nazbeen Academy does not sell signals, managed accounts or automated trading systems, and it never promises profits or guaranteed returns.",
        ],
      },
      {
        id: "simulated",
        heading: "4. Simulated performance is not live performance",
        paragraphs: [
          "Results from historical replay, simulators and hypothetical scenarios have inherent limitations: they do not involve real money, and they cannot account for execution frictions such as slippage, re-quotes, spread changes, or the emotional pressure of live positions. Simulated or hypothetical performance results have certain limitations and are not an indication of future live results.",
        ],
      },
      {
        id: "no-guarantees",
        heading: "5. No profits are guaranteed",
        paragraphs: [
          "No educational product, strategy or tool can guarantee trading success. Past performance — real or simulated — does not predict future results. Any person or service claiming guaranteed profits from Forex trading is misrepresenting reality.",
        ],
      },
      {
        id: "your-responsibility",
        heading: "6. Your responsibility",
        paragraphs: [
          "You are solely responsible for your trading decisions in any account — practice or live. The academy's role is to teach concepts, process and risk awareness; it cannot verify what you do elsewhere, and it bears no responsibility for decisions you make on other platforms.",
        ],
      },
    ],
  },
};

/** Visible on every legal page — honesty about review status. */
export const LEGAL_REVIEW_BANNER =
  "This page is original starter content. It must be reviewed by a qualified legal professional before public launch — it is not legal advice.";
