"use client";

import { useSyncExternalStore } from "react";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";

const emptySubscribe = () => () => {};

/**
 * Mount-gated Toaster.
 *
 * sonner renders theme-dependent markup that differs between the server
 * render (where next-themes' resolved theme is not yet known) and the
 * client after mount — a guaranteed hydration mismatch. Via
 * useSyncExternalStore the component renders nothing during SSR and
 * hydration, then mounts the toaster in a post-hydration render. Toasts
 * only ever fire from user interactions, which happen after mount anyway.
 */
export function Toaster() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  ) ? (
    <SonnerToaster position="bottom-right" />
  ) : null;
}
