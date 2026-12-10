# PWA, offline shell and web push

The Academy is installable as a Progressive Web App and can mirror in-app
notifications to browsers that support Web Push. Both features are optional and
degrade honestly: nothing is simulated when the deployment is not configured.

## Manifest and installability

- `src/app/manifest.ts` is served at `/manifest.webmanifest`; root metadata adds
  the manifest link, PNG icons and the Apple web-app tags.
- Icons live in `public/icons/` and are regenerated with
  `node scripts/generate-pwa-icons.mjs` (no external dependencies).
- `start_url` is `/dashboard`; signed-out installs land on the login redirect,
  which is expected.
- Install prompts are left to the browser. There is no custom "Install" button
  pretending to work on platforms that do not support one.

## Service worker and offline behaviour

`public/sw.js` (served with `no-cache` and scope `/`) is registered only in
production builds, so `next dev` is never affected by cached chunks.

- Precache: `/offline` and the icon set.
- Navigations: network-first, falling back to the cached offline page. HTML is
  **never** cached — authenticated pages are per-user and caching them could
  leak one account's data to the next person on a shared device.
- `/_next/static/*` and `/icons/*`: cache-first with lazy fill.
- `/api/*` and non-GET requests are never intercepted.
- Push payloads are rendered with `showNotification`; clicks are restricted to
  same-origin URLs from the payload.

## Web push configuration

Generate a key pair once:

```bash
npx web-push generate-vapid-keys
```

Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:` or
`https://` contact). Without all three, Settings → Notifications states that
push is not configured and in-app notifications keep working.

Behaviour:

- `POST /api/push/subscribe` upserts one row per browser endpoint
  (`push_subscriptions`), re-assigning the endpoint to the signed-in user.
  A user keeps at most 20 devices; older rows are trimmed.
- `DELETE /api/push/subscribe` removes the endpoint for the current user only.
- `POST /api/push/test` sends one real push to the current user's devices and
  returns actual delivery counts (test sends are limited to 5/hour).
- `createNotification` writes the in-app row first, then awaits a push mirror.
  Expired endpoints (404/410) are deleted; repeated transient failures remove
  the row after 10 attempts.
- Category preferences gate pushes: muting learning reminders, course updates,
  announcements or community activity also mutes those pushes. Security,
  payment and subscription notifications are transactional and always go out to
  subscribed devices.

Push requires HTTPS in production. On iOS, push works only after the app is
added to the Home Screen (iOS 16.4+).
