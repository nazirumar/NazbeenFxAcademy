"use client";

import { Button } from "@/components/ui/button";

/** Opens the browser print dialog — the printable certificate doubles as PDF. */
export function PrintButton() {
  return (
    <Button size="sm" variant="outline" onClick={() => window.print()}>
      Print / save as PDF
    </Button>
  );
}
