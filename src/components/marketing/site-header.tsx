"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { UserMenu } from "@/components/shared/user-menu";
import { Button } from "@/components/ui/button";
import { MARKETING_NAV } from "@/config/navigation";
import { signOutAction } from "@/modules/auth/actions";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/types/auth";

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Marketing navbar: sticky with a subtle background transition on scroll,
 * correct active-link state, and an accessible slide-in mobile menu
 * (Escape closes, background scroll locked, links are marked aria-current).
 *
 * `user` comes from the server layout so a signed-in visitor sees Dashboard
 * and their account menu instead of Log in / Get started.
 */
export function MarketingNavbar({
  user,
  brand,
}: {
  user: SessionUser | null;
  brand?: { name: string; tagline: string; logoAssetId: string | null; logoDarkAssetId: string | null };
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const logoProps = {
    name: brand?.name,
    tagline: brand?.tagline,
    mediaId: brand?.logoAssetId,
    darkMediaId: brand?.logoDarkAssetId,
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    // Initial sync happens on the next frame (not synchronously in the
    // effect) to avoid cascading renders on mount.
    const frame = requestAnimationFrame(onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Close the mobile menu on route change — derived state reset during
  // render (React's recommended pattern; avoids a setState-in-effect).
  const [lastPathname, setLastPathname] = useState(pathname);
  if (lastPathname !== pathname) {
    setLastPathname(pathname);
    setOpen(false);
  }

  // Escape closes the mobile menu; scroll is locked while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-colors duration-300",
        scrolled
          ? "border-border bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75"
          : "border-transparent bg-background",
      )}
    >
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo {...logoProps} />
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {MARKETING_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              title={item.title}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              className={cn(
                "relative rounded-md px-3 py-1.5 text-sm transition-colors hover:bg-muted hover:text-foreground",
                isActive(pathname, item.href)
                  ? "font-medium text-foreground"
                  : "text-muted-foreground",
              )}
            >
              {item.label}
              {isActive(pathname, item.href) ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-primary"
                />
              ) : null}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle className="hidden sm:inline-flex" />
          {user ? (
            <>
              <Button variant="ghost" asChild className="hidden sm:inline-flex">
                <Link href="/dashboard">Dashboard</Link>
              </Button>
              <div className="hidden sm:block">
                <UserMenu user={user} />
              </div>
            </>
          ) : (
            <>
              <Button variant="ghost" asChild className="hidden sm:inline-flex">
                <Link href="/login">Log in</Link>
              </Button>
              <Button asChild className="hidden sm:inline-flex">
                <Link href="/register">Get started</Link>
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? (
              <X className="size-4.5" aria-hidden="true" />
            ) : (
              <Menu className="size-4.5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {/* Mobile slide-in menu */}
      <div
        aria-hidden={!open}
        className={cn(
          "fixed inset-0 z-50 md:hidden",
          open ? "pointer-events-auto" : "pointer-events-none",
        )}
      >
        <div
          className={cn(
            "absolute inset-0 bg-background/70 backdrop-blur-sm transition-opacity duration-200",
            open ? "opacity-100" : "opacity-0",
          )}
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
        <div
          id="mobile-nav"
          role="dialog"
          aria-modal={open || undefined}
          aria-label="Menu"
          className={cn(
            "absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col border-l border-border bg-card shadow-2xl transition-transform duration-300 ease-out",
            open ? "translate-x-0" : "translate-x-full",
          )}
        >
          <div className="flex h-14 items-center justify-between border-b border-border px-4">
            <Logo showTagline={false} {...logoProps} />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close menu"
              tabIndex={open ? 0 : -1}
              onClick={() => setOpen(false)}
            >
              <X className="size-4.5" aria-hidden="true" />
            </Button>
          </div>
          <nav aria-label="Mobile" className="flex flex-col gap-1 p-4">
            {MARKETING_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                tabIndex={open ? 0 : -1}
                aria-current={isActive(pathname, item.href) ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-2.5 text-sm transition-colors hover:bg-muted",
                  isActive(pathname, item.href)
                    ? "bg-muted font-medium text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto flex items-center gap-2 border-t border-border p-4">
            {user ? (
              <>
                <Button className="flex-1" asChild>
                  <Link href="/dashboard" tabIndex={open ? 0 : -1}>
                    Dashboard
                  </Link>
                </Button>
                <form action={signOutAction} className="flex-1">
                  <Button
                    type="submit"
                    variant="outline"
                    className="w-full"
                    tabIndex={open ? 0 : -1}
                  >
                    Sign out
                  </Button>
                </form>
              </>
            ) : (
              <>
                <Button variant="outline" className="flex-1" asChild>
                  <Link href="/login" tabIndex={open ? 0 : -1}>
                    Log in
                  </Link>
                </Button>
                <Button className="flex-1" asChild>
                  <Link href="/register" tabIndex={open ? 0 : -1}>
                    Get started
                  </Link>
                </Button>
              </>
            )}
            <ThemeToggle />
          </div>
        </div>
      </div>
    </header>
  );
}
