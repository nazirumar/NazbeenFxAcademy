/**
 * Navigation maps (Phase 02). Pure data — consumed by layout components.
 * Every route listed here must exist in the app router.
 */
import type { Role } from "@/modules/auth/roles";

export interface NavItem {
  label: string;
  href: string;
  /** Short hint shown on hover / aria-label. */
  title?: string;
}

export const MARKETING_NAV: readonly NavItem[] = [
  { label: "Academy", href: "/academy", title: "Course catalog and learning paths" },
  { label: "Resources", href: "/resources", title: "Free educational articles" },
  {
    label: "Trading Tools",
    href: "/tools",
    title: "Practice technology: Market Lab, journal, calculators",
  },
  { label: "Pricing", href: "/pricing" },
  { label: "About", href: "/about" },
] as const;

export interface NavSection {
  id:
    | "main"
    | "secondary"
    | "learning"
    | "mentorship"
    | "instructors"
    | "live"
    | "journal"
    | "ai"
    | "tutor"
    | "workspace"
    | "teaching";
  /** Sidebar group heading. Defaults to "Academy" for `main`, "Account" otherwise. */
  label?: string;
  /** Section is only rendered for accounts at or above this role. */
  minRole?: Role;
  items: readonly NavItem[];
}

export const DASHBOARD_NAV: readonly NavSection[] = [
  {
    id: "main",
    items: [
      { label: "Overview", href: "/dashboard", title: "Your progress at a glance" },
      { label: "My Learning", href: "/dashboard/learning" },
      { label: "Roadmap", href: "/dashboard/learning/roadmap" },
      { label: "Market Lab", href: "/dashboard/market-lab" },
      { label: "Market Replay", href: "/dashboard/market-replay" },
      { label: "News", href: "/dashboard/news", title: "High-impact EUR/USD economic calendar" },
      { label: "Trading Journal", href: "/dashboard/journal" },
      { label: "Strategy Lab", href: "/dashboard/journal/strategies" },
      {
        label: "AI Tutor",
        href: "/dashboard/tutor",
        title: "Learn the market. Master your process.",
      },
      { label: "Community", href: "/community" },
      {
        label: "Resources",
        href: "/resources",
        title: "Free educational articles (public library)",
      },
    ],
  },
  {
    id: "mentorship",
    items: [
      { label: "Mentorship", href: "/dashboard/mentorship" },
      { label: "My programs", href: "/dashboard/mentorship/my-programs" },
      { label: "Sessions", href: "/dashboard/mentorship/sessions" },
      { label: "Applications", href: "/dashboard/mentorship/applications" },
    ],
  },
  {
    id: "instructors",
    items: [
      { label: "Instructors", href: "/dashboard/instructors" },
      { label: "Teach at Nazbeen", href: "/dashboard/teaching/apply" },
    ],
  },
  {
    id: "learning",
    items: [
      {
        label: "My Learning",
        href: "/dashboard/learning",
        title: "Roadmap, progress, skills and study habits",
      },
      { label: "Roadmap", href: "/dashboard/learning/roadmap" },
      { label: "Skills", href: "/dashboard/learning/skills" },
      { label: "Achievements", href: "/dashboard/learning/achievements" },
      { label: "Points", href: "/dashboard/learning/points" },
      { label: "Streaks", href: "/dashboard/learning/streaks" },
      { label: "Goals", href: "/dashboard/learning/goals" },
      { label: "Analytics", href: "/dashboard/learning/analytics" },
    ],
  },
  {
    id: "live",
    items: [
      {
        label: "Live Overview",
        href: "/dashboard/live",
        title: "Upcoming classes, webinars and sessions",
      },
      { label: "All Sessions", href: "/dashboard/live/sessions" },
      { label: "Calendar", href: "/dashboard/live/calendar" },
      { label: "My Sessions", href: "/dashboard/live/my-sessions" },
      { label: "Attended", href: "/dashboard/live/attended" },
      { label: "Replays", href: "/dashboard/live/replays" },
      { label: "Resources", href: "/dashboard/live/resources" },
    ],
  },
  {
    id: "journal",
    items: [
      {
        label: "Journal Overview",
        href: "/dashboard/journal",
        title: "Your trading journal at a glance",
      },
      { label: "Trades", href: "/dashboard/journal/trades" },
      { label: "Analytics", href: "/dashboard/journal/analytics" },
      { label: "Calendar", href: "/dashboard/journal/calendar" },
      { label: "Strategies & Setups", href: "/dashboard/journal/strategies" },
      { label: "Reviews", href: "/dashboard/journal/reviews" },
      { label: "Journal Settings", href: "/dashboard/journal/settings" },
    ],
  },
  {
    id: "ai",
    items: [
      {
        label: "AI Journal Assistant",
        href: "/dashboard/ai-journal",
        title: "Evidence-based AI analysis of your journal",
      },
      { label: "AI Chat", href: "/dashboard/ai-journal/chat" },
      { label: "AI Insights", href: "/dashboard/ai-journal/insights" },
      { label: "AI Reviews", href: "/dashboard/ai-journal/reviews" },
      { label: "AI Goals", href: "/dashboard/ai-journal/goals" },
    ],
  },
  {
    id: "tutor",
    items: [
      {
        label: "AI Tutor",
        href: "/dashboard/tutor",
        title: "Learn the market. Master your process.",
      },
      { label: "Tutor Chat", href: "/dashboard/tutor/chat" },
      { label: "Topic Library", href: "/dashboard/tutor/topics" },
      { label: "Practice Quiz", href: "/dashboard/tutor/quiz" },
      { label: "Flashcards", href: "/dashboard/tutor/flashcards" },
      { label: "Roadmap", href: "/dashboard/tutor/roadmap" },
    ],
  },
  {
    id: "secondary",
    items: [
      { label: "Notifications", href: "/dashboard/notifications" },
      { label: "Certificates", href: "/dashboard/certificates" },
      { label: "Billing", href: "/dashboard/billing", title: "Membership, payments and invoices" },
      { label: "Profile", href: "/dashboard/profile" },
      { label: "Settings", href: "/dashboard/settings" },
      { label: "Help", href: "/dashboard/help" },
    ],
  },
] as const;

/**
 * Role-gated shortcuts into the authoring surfaces.
 *
 * The student dashboard is where every signed-in account lands, so without
 * these an ADMIN/SUPER_ADMIN (or INSTRUCTOR) has no visible route to /admin or
 * /instructor — the admin shell is a separate layout with its own sidebar, and
 * nothing in the student shell linked to it.
 */
export const WORKSPACE_NAV: readonly NavSection[] = [
  {
    id: "workspace",
    label: "Administration",
    minRole: "ADMIN",
    items: [
      { label: "Admin console", href: "/admin", title: "Platform administration" },
      { label: "Courses", href: "/admin/courses", title: "Create, edit and publish courses" },
      { label: "Categories", href: "/admin/categories" },
      { label: "Students", href: "/admin/students" },
    ],
  },
  {
    id: "teaching",
    label: "Teaching",
    minRole: "INSTRUCTOR",
    items: [
      { label: "Instructor studio", href: "/instructor", title: "Manage the courses you teach" },
      { label: "My courses", href: "/instructor/courses" },
      { label: "Live sessions", href: "/instructor/live" },
      { label: "Assessments", href: "/instructor/assessments" },
      {
        label: "Earnings",
        href: "/instructor/earnings",
        title: "Your calculated compensation statements",
      },
    ],
  },
] as const;

export const ADMIN_NAV: readonly NavItem[] = [
  { label: "Overview", href: "/admin" },
  { label: "Analytics", href: "/admin/analytics" },
  { label: "Students", href: "/admin/students" },
  { label: "Courses", href: "/admin/courses" },
  { label: "Categories", href: "/admin/categories" },
  { label: "Instructors", href: "/admin/instructors" },
  { label: "Memberships", href: "/admin/memberships" },
  { label: "Coupons", href: "/admin/memberships/coupons" },
  { label: "Gifts", href: "/admin/memberships/gifts" },
  { label: "Subscriptions", href: "/admin/subscriptions" },
  { label: "Payments", href: "/admin/payments" },
  { label: "Revenue", href: "/admin/revenue" },
  { label: "Lessons", href: "/admin/lessons" },
  { label: "Learning Paths", href: "/admin/learning/paths" },
  { label: "Skills", href: "/admin/learning/skills" },
  { label: "Community", href: "/admin/community" },
  { label: "Learning", href: "/admin/learning" },
  { label: "Mentorship", href: "/admin/mentorship" },
  { label: "Live Learning", href: "/admin/live" },
  { label: "AI Settings", href: "/admin/ai-settings" },
  { label: "AI Tutor", href: "/admin/tutor" },
  { label: "AI Knowledge", href: "/admin/tutor/knowledge" },
  { label: "Platform Settings", href: "/admin/platform-settings" },
  { label: "CMS pages", href: "/admin/cms" },
  { label: "Media library", href: "/admin/media" },
  { label: "Brand", href: "/admin/brand" },
  { label: "Users", href: "/admin/users" },
  { label: "Roles & approvals", href: "/admin/roles" },
  { label: "Content governance", href: "/admin/content" },
  { label: "Course quality", href: "/admin/courses/quality" },
  { label: "Payment operations", href: "/admin/payments/operations" },
  { label: "Subscription operations", href: "/admin/subscriptions/operations" },
  { label: "Webhook operations", href: "/admin/webhooks/operations" },
  { label: "Security", href: "/admin/security" },
  { label: "Communications", href: "/admin/communications" },
  { label: "Email templates", href: "/admin/communications/email-templates" },
  { label: "Announcements", href: "/admin/communications/announcements" },
  { label: "Notifications admin", href: "/admin/notifications" },
  { label: "Messages", href: "/admin/messages" },
  { label: "Settings", href: "/admin/settings" },
  { label: "Feature flags", href: "/admin/feature-flags" },
  { label: "System health", href: "/admin/system/health" },
  { label: "Reports & exports", href: "/admin/reports" },
  { label: "Audit Logs", href: "/admin/audit-logs" },
] as const;

export const FOOTER_NAV: readonly { title: string; links: readonly NavItem[] }[] = [
  {
    title: "Academy",
    links: [
      { label: "Course catalog", href: "/academy" },
      { label: "Learning paths", href: "/academy#paths" },
      { label: "Free resources", href: "/resources" },
      { label: "Trading tools", href: "/tools" },
    ],
  },
  {
    title: "Platform",
    links: [
      { label: "Pricing", href: "/pricing" },
      { label: "About", href: "/about" },
      { label: "Contact", href: "/contact" },
      { label: "FAQ", href: "/faq" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms of service", href: "/terms" },
      { label: "Privacy policy", href: "/privacy" },
      { label: "Risk disclosure", href: "/risk-disclosure" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Log in", href: "/login" },
      { label: "Create account", href: "/register" },
      { label: "Forgot password", href: "/forgot-password" },
      { label: "Dashboard", href: "/dashboard" },
    ],
  },
] as const;
