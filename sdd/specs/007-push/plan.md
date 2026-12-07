# Plan — 007-push

> Status: approved under D-013, 2026-12-06

## 1. Approach
- `src/worker/lib/webpush.ts`: VAPID JWT (ES256) + RFC 8291 aes128gcm with WebCrypto; `sendPush` returns ok / gone / error.
- `public/sw.js`: push → notification with actions; notificationclick → POST snooze/end or open the app. No caching.
- `public/manifest.webmanifest`, icons drawn by `scripts/icons.mjs`; `index.html` links them.
- `src/web/push.ts`: state (unsupported / needs-home-screen / blocked / off / on), turn on/off.
- Alerts screen "This phone" section; Today nudge while off.

## 2. Task groups
### TG-71 — Crypto + routes [satisfies: FR-601–FR-603, FR-605, NFR-601, NFR-602]
- [x] webpush.ts, routes, gone cleanup
### TG-72 — Service worker + install [satisfies: FR-606, FR-607]
- [x] sw.js, manifest, icons
### TG-73 — Screen [satisfies: FR-601, FR-603, FR-604]
- [x] Alerts screen, Today nudge
### TG-74 — Tests
- [x] crypto round trip, API, e2e
