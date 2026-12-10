/**
 * Service worker for the Nazbeen Academy PWA.
 *
 * Scope is deliberately narrow and honest:
 *  - an offline fallback page (and the two icons it needs) are precached;
 *  - immutable build assets under /_next/static and /icons are cached lazily;
 *  - navigations are network-first and NEVER cached, because authenticated
 *    pages are per-user — caching them could leak one account's data to the
 *    next person using the same device;
 *  - /api/* is never touched;
 *  - push messages show a notification and route clicks into the app.
 *
 * Bump CACHE_VERSION when the precache list changes.
 */
const CACHE_VERSION = "nazbeen-shell-v1";
const OFFLINE_URL = "/offline";
const PRECACHE_URLS = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png", "/icons/badge-72.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() =>
        caches
          .open(CACHE_VERSION)
          .then((cache) => cache.match(OFFLINE_URL))
          .then((cached) => cached ?? Response.error()),
      ),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      }),
    );
  }
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "Nazbeen Academy", body: event.data ? event.data.text() : "" };
  }

  const title = typeof payload.title === "string" && payload.title.trim() ? payload.title : "Nazbeen Academy";
  const body = typeof payload.body === "string" ? payload.body : "";
  const target = safeUrl(payload.url);

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-72.png",
      data: { url: target },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = safeUrl(event.notification.data && event.notification.data.url);

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url === target && "focus" in client) return client.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});

/** Only same-origin http(s) targets are allowed — a payload cannot redirect away. */
function safeUrl(raw) {
  const fallback = self.location.origin + "/dashboard/notifications";
  if (typeof raw !== "string" || raw.length === 0) return fallback;
  try {
    const url = new URL(raw, self.location.origin);
    if (url.origin !== self.location.origin) return fallback;
    return url.href;
  } catch {
    return fallback;
  }
}
