import Link from "next/link";
import { Logo } from "@/components/shared/logo";

/**
 * Auth pages shell — centered card, minimal chrome, always an exit back to
 * the public site.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center px-4 py-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_40%_at_50%_0%,--alpha(var(--color-primary)/8%),transparent_70%)]"
      />
      <div className="relative w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <Logo showTagline={false} />
        </div>
        {children}
        <p className="text-center text-xs text-muted-foreground">
          Education only — trading involves substantial risk of loss.{" "}
          <Link href="/" className="font-medium text-primary underline-offset-4 hover:underline">
            Back to the academy
          </Link>
        </p>
      </div>
    </div>
  );
}
