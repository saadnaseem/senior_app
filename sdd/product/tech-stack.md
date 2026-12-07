# Tech Stack — the HOW

Status: DRAFT (awaiting approval) · Last updated: 2026-12-06
Greenfield: every entry is PROPOSED unless marked USER (chosen by the owner).

| # | Area | Choice |
|---|---|---|
| 1 | Language | TypeScript 5.x, `strict: true`, front and back end |
| 2 | Runtime / platform | Cloudflare Workers (USER: Cloudflare free tier) |
| 3 | API framework | Hono on Workers, JSON REST under `/api` |
| 3 | UI | React 18 + Vite, single-page PWA, Tailwind CSS; served as Workers static assets |
| 3 | Background jobs | Cloudflare Cron Trigger, every minute, runs the reminder/escalation sweep |
| 4 | Database | Cloudflare D1 (SQLite); plain SQL migrations via `wrangler d1 migrations` |
| 4 | Live sync | One Durable Object per care circle holding WebSocket connections (hibernation API); clients fall back to refetch on reconnect |
| 5 | Auth | Invite token in link + member name + family PIN (USER). PIN stored as salted hash; session is a signed, HttpOnly, SameSite=Lax cookie, 90-day rolling. PIN attempts rate-limited |
| 6 | Telegram | Bot API `sendMessage` to one family group (USER). Failure posture: retry up to 3 times, record failure, never block logging |
| 6 | Web Push | VAPID web push sent from the Worker (USER). Failure posture: drop expired subscriptions, Telegram remains the backstop |
| 7 | Build / packages | npm, committed `package-lock.json`, `wrangler` for dev and deploy |
| 8 | Testing | Vitest + `@cloudflare/vitest-pool-workers` for API, schedule and escalation logic; Playwright for the phone-viewport end-to-end path |
| 12 | Charts | Hand-rolled SVG or one small chart lib (≤ 50 kB gz) |
| 15 | Environments | local (`wrangler dev`, local D1) → production (one Worker). No staging in v1 |

## 8. Testing bar

- Must always have a test: occurrence generation from the schedule, due/overdue state, escalation
  timing, time-zone conversion, daily urine total, auth/PIN checks.
- Time is injected (a clock function), never read directly, so reminder logic is testable.
- Mergeable = `npm run typecheck && npm run lint && npm test` all green; e2e green before deploy.

## 9. Code conventions

- Layout: `src/worker/` (API, cron, Durable Object), `src/web/` (React app), `src/shared/`
  (types and pure domain logic used by both), `migrations/`, `tests/`.
- Domain logic (schedule → occurrences, state, totals) is pure functions in `src/shared/`.
- All timestamps stored as UTC ISO strings; the circle stores an IANA time zone; conversion at the edges only.
- Validation with zod at every API boundary. Errors returned as `{ error: { code, message } }`.
- ESLint + Prettier. Secrets only via `wrangler secret`; `.dev.vars` git-ignored.

## 10. Dependency policy

Small, maintained, permissively licensed libraries are fine without asking. Anything that adds a
paid service, a second hosting provider, or > 100 kB gz to the client needs an entry in `decisions.md`.

## 11. Security bar

- Every `/api` route except join requires a valid session bound to the circle.
- Invite token is ≥ 128 bits of randomness and rotatable; rotating it does not log out existing members.
- No health data, PINs or tokens in logs or URLs (invite token excepted, by nature of a link).
- `noindex` headers; no third-party analytics or trackers.
- Entries are soft-deleted / versioned (who, when, previous value).
- Telegram messages contain item names and times only as much as the family group needs. [ASSUMED: item names in the group chat are acceptable]

## 12. Accessibility bar

WCAG 2.2 AA. Body text ≥ 18 px, touch targets ≥ 48 px, contrast ≥ 4.5:1 (status never by colour
alone: icon + word), works at 200% zoom, respects reduced motion.

## 13. Observability

Structured JSON logs via Workers logs. Each cron sweep logs counts (due, reminded, escalated,
failed sends). A `/api/health` endpoint reports the last successful sweep time; a stale sweep
(> 5 min) is shown as a banner in the app.

## 14. Performance budgets

- Today screen usable in ≤ 2 s on a mid-range phone over 4G; client JS ≤ 200 kB gz.
- An entry made on one phone appears on other open phones in ≤ 3 s.
- Reminder sent within 90 s of the due time.

## Assumptions

- [ASSUMED: free-tier limits (Workers requests, D1, Durable Objects, cron) comfortably cover one family]
- [ASSUMED: deployment under a `*.workers.dev` address initially; custom domain optional later]
- [ASSUMED: the owner creates the Telegram bot via BotFather and adds it to the family group at setup]
