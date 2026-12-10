"use client";

import { useEffect } from "react";

/**
 * Registers the service worker in production builds only.
 *
 * Dev servers rewrite chunks on every edit, so a caching worker would serve
 * stale modules and make local development confusing. Push and offline support
 * are therefore production (or preview deployment) features, which matches the
 * browser requirement for HTTPS.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    const register = () => {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => undefined);
    };

    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
