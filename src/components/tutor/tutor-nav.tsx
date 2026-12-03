"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/dashboard/tutor", label: "Overview" },
  { href: "/dashboard/tutor/chat", label: "Chat" },
  { href: "/dashboard/tutor/topics", label: "Topics" },
  { href: "/dashboard/tutor/quiz", label: "Quiz" },
  { href: "/dashboard/tutor/flashcards", label: "Flashcards" },
  { href: "/dashboard/tutor/roadmap", label: "Roadmap" },
  { href: "/dashboard/tutor/history", label: "History" },
  { href: "/dashboard/tutor/settings", label: "Settings" },
] as const;

export function TutorNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Tutor sections" className="flex flex-wrap gap-1.5">
      {ITEMS.map((item) => {
        const active = item.href === "/dashboard/tutor" ? pathname === item.href : pathname.startsWith(item.href);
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
