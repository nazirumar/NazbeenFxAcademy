"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/dashboard/journal", label: "Overview" },
  { href: "/dashboard/journal/trades", label: "Trades" },
  { href: "/dashboard/journal/analytics", label: "Analytics" },
  { href: "/dashboard/journal/calendar", label: "Calendar" },
  { href: "/dashboard/journal/strategies", label: "Strategies" },
  { href: "/dashboard/journal/reviews", label: "Reviews" },
  { href: "/dashboard/journal/settings", label: "Settings" },
] as const;

/** Sub-navigation for the journal area (current route highlighted). */
export function JournalNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Journal sections" className="flex flex-wrap gap-1.5">
      {ITEMS.map((item) => {
        const active = item.href === "/dashboard/journal" ? pathname === item.href : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
