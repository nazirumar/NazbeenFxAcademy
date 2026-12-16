import { FRAMEWORK_STEPS, TRANSPARENCY_COMMITMENTS } from "@/config/marketing-content";
import { SITE } from "@/config/site";
import { cmsPageSchema, type CmsPageInput } from "@/modules/cms/schemas";

/**
 * Parity-only migration helpers for static marketing pages. They convert
 * reviewed existing copy into validated CMS draft input. No invented claims,
 * no overwrite of existing CMS pages.
 */

export const ABOUT_CMS_KEY = "about";
export const CONTACT_CMS_KEY = "contact";
export const RESOURCES_CMS_KEY = "resources";

export function buildAboutCmsInput(): CmsPageInput {
  return cmsPageSchema.parse({
    key: ABOUT_CMS_KEY,
    title: "About the academy",
    status: "DRAFT",
    seo: {
      title: "About the academy",
      description:
        "Why Nazbeen Academy exists: structured, practical, risk-first Forex education with a commitment to transparency. No signal selling, no profit promises.",
      canonicalPath: "/about",
      noIndex: false,
    },
    blocks: [
      {
        type: "HERO",
        eyebrow: "About Nazbeen Academy",
        heading: "About the Academy",
        description: SITE.tagline,
      },
      {
        type: "RICH_TEXT",
        heading: "Our story",
        body:
          "Most Forex education online is either an advertisement or an ego project. Beginners are sold dreams by people whose track records cannot be verified, and the few who study seriously end up stitching knowledge together from scattered videos, forums and expensive mistakes.\n\nNazbeen Academy is a response to that: a structured curriculum, a practice environment on historical data, and review tools that measure your process. The goal is not to tell you what the market will do — nobody can — but to make you harder to hurt and easier to improve.",
      },
      {
        type: "RICH_TEXT",
        heading: "Our mission",
        body:
          "Make Forex education more structured, practical, accessible and focused on long-term skill development — so that a student who finishes our paths understands the market, manages risk by default, and can improve on their own evidence.",
      },
      {
        type: "FEATURE_GRID",
        heading: "Our philosophy",
        items: [
          {
            title: "Structure over improvisation",
            description:
              "Courses follow a deliberate order with checkpoints, because random videos produce random understanding.",
          },
          {
            title: "Practice before real money",
            description:
              "Analysis and execution are trained on historical data and simulators, where mistakes cost nothing and teach everything.",
          },
          {
            title: "Process over prediction",
            description:
              "Nobody consistently calls the market. A written, reviewable process is the only defensible edge an education can give you.",
          },
        ],
      },
      {
        type: "RICH_TEXT",
        heading: "Why risk management matters",
        body:
          "Trading foreign exchange involves substantial risk, and leverage amplifies losses as readily as gains. Most retail traders lose money — not because entries are hard, but because sizing, drawdowns and emotions are unmanaged. That is why the curriculum starts with risk, not with setups.\n\nEvery course, drill and tool at the academy treats protection of capital as the prerequisite for everything else. If you take one idea from this page: risk you cannot define is risk you cannot survive.",
      },
      {
        type: "FEATURE_GRID",
        heading: "How we teach",
        items: FRAMEWORK_STEPS.map((step) => ({
          title: step.title,
          description: step.description,
        })),
      },
      {
        type: "LINK_LIST",
        heading: "Our commitment to transparency",
        links: [
          ...TRANSPARENCY_COMMITMENTS.map((item) => ({
            label: item.commitment,
            href: "/risk-disclosure",
            description: "What we will never do.",
          })),
          {
            label: "Read the risk disclosure",
            href: "/risk-disclosure",
            description: SITE.riskDisclaimer,
          },
        ],
      },
      {
        type: "RICH_TEXT",
        heading: "Where the platform is today",
        body:
          "The core learning loop is live: accounts and sessions, the student dashboard and admin area, database-backed courses and lessons, Market Lab and Market Replay on real historical candles, the trading journal with analytics, the AI tutor and moderated community spaces. Live sessions, certificates and mentorship run on the same records.\n\nWhat remains is depth, not scaffolding: more published curricula, more live sessions and more mentorship capacity. We add those openly instead of announcing them in advance — every page states only what is available today.",
      },
    ],
  });
}

export function buildContactCmsInput(): CmsPageInput {
  return cmsPageSchema.parse({
    key: CONTACT_CMS_KEY,
    title: "Contact",
    status: "DRAFT",
    seo: {
      title: "Contact",
      description:
        "Contact Nazbeen Academy: questions about courses, memberships, tools, technical issues or account support.",
      canonicalPath: "/contact",
      noIndex: false,
    },
    blocks: [
      {
        type: "HERO",
        eyebrow: "Contact",
        heading: "Contact the academy.",
        description:
          "Questions about courses, memberships, tools or your account — send them here. Every field is validated and every submission is recorded.",
      },
      {
        type: "FEATURE_GRID",
        heading: "Before you send a message",
        items: [
          {
            title: "Response time",
            description:
              "Every message is recorded immediately. Replies depend on operator availability — there is no guaranteed response window, and no message is silently discarded.",
          },
          {
            title: "What happens to your message",
            description:
              "Every submission is saved to the academy inbox immediately. When email delivery is configured the operator is also notified by email — either way, your message is kept and readable by the team.",
          },
          {
            title: "Privacy",
            description:
              "We use your details only to reply to your inquiry. See the privacy policy for how this platform handles data.",
            href: "/privacy",
          },
          {
            title: "Faster answers",
            description:
              "Many questions are answered in the FAQ — memberships, payments, tools and risk are covered there.",
            href: "/faq",
          },
        ],
      },
    ],
  });
}

export function buildResourcesCmsInput(): CmsPageInput {
  return cmsPageSchema.parse({
    key: RESOURCES_CMS_KEY,
    title: "Free learning resources",
    status: "DRAFT",
    seo: {
      title: "Free learning resources",
      description:
        "Free Forex education articles from Nazbeen Academy: currency pairs, pips, market structure, liquidity, Smart Money Concepts, position sizing and trading journals.",
      canonicalPath: "/resources",
      noIndex: false,
    },
    blocks: [
      {
        type: "HERO",
        eyebrow: "Resources",
        heading: "Free learning resources.",
        description:
          "Original educational articles on the basics, market structure, liquidity and risk — open to everyone, no account required. Education only, never financial advice.",
      },
    ],
  });
}
