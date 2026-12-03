import Link from "next/link";
import { Bookmark, Compass, MessageSquare, ScrollText, Search } from "lucide-react";

const LINKS = [
  { href: "/community", label: "Feed", icon: Compass },
  { href: "/community/spaces", label: "Spaces", icon: MessageSquare },
  { href: "/community/search", label: "Search", icon: Search },
  { href: "/community/bookmarks", label: "Bookmarks", icon: Bookmark },
  { href: "/community/guidelines", label: "Guidelines", icon: ScrollText },
] as const;

/** Community sub-navigation (Phase 10) — mirrors the journal/tutor navs. */
export function CommunityNav({ active }: { active: string }) {
  return (
    <nav aria-label="Community" className="flex flex-wrap gap-2">
      {LINKS.map((link) => {
        const isActive = active === link.href;
        const Icon = link.icon;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isActive ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors ${
              isActive
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:bg-secondary hover:text-foreground"
            }`}
          >
            <Icon className="size-4" aria-hidden />
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
