"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

/**
 * CSS-driven toggle: no mounted state needed, so there is no hydration
 * mismatch. Dark is the default brand theme.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle color theme"
      className={className}
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="hidden size-4.5 dark:block" aria-hidden="true" />
      <Moon className="block size-4.5 dark:hidden" aria-hidden="true" />
    </Button>
  );
}
