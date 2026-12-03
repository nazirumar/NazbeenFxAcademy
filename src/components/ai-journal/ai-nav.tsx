"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/dashboard/ai-journal", label: "Overview" },
  { href: "/dashboard/ai-journal/chat", label: "Chat" },
  { href: "/dashboard/ai-journal/insights", label: "Insights" },
  { href: "/dashboard/ai-journal/reviews", label: "AI Reviews" },
  { href: "/dashboard/ai-journal/discipline", label: "Discipline" },
  { href: "/dashboard/ai-journal/strategies", label: "Strategies" },
  { href: "/dashboard/ai-journal/goals", label: "Goals" },
  { href: "/dashboard/ai-journal/settings", label: "Settings" },
] as const;

export function AiJournalNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="AI journal sections" className="flex flex-wrap gap-1.5">
      {ITEMS.map((item) => {
        const active = item.href === "/dashboard/ai-journal" ? pathname === item.href : pathname.startsWith(item.href);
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
