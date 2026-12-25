# Dad's care chart

Shared live daily care checklist for one senior. Cloudflare Worker (Hono API + D1) serving a React PWA.

## Spec-driven development
`sdd/` is the source of truth. Read `sdd/product/{mission,tech-stack,roadmap,decisions}.md` and the
feature's `sdd/specs/NNN-slug/{requirements,plan,validation}.md` before changing code. Requirement
changes go into the spec first, then the code. Tests are named after requirement IDs (`FR-010: ...`).

## Commands
Node 22 is required (`nvm use`, see `.nvmrc`).

- `npm run dev` — build the web app and run the Worker locally on http://localhost:8787
- `npm run typecheck && npm run lint && npm test` — the pre-merge gate
- `npm run test:object` — the API tests with the app inside a circle's own object (016 trial; not part of the gate)
- `npm run e2e` — Playwright phone-viewport run against a fresh local database (`scripts/e2e-server.sh`).
  Needs Playwright's Chromium (`npx playwright install chromium`), or `PW_CHANNEL=chrome npm run e2e` to use installed Chrome.
  Set `E2E_PORT` (default 8788) when another e2e server is already using the port.
- `npm run deploy:test` — build, migrate and deploy the test app (seniorapp-test); `npm run deploy` does the same for Dad's app and needs the owner's go-ahead
  It refuses uncommitted or unpushed code (`scripts/check-deploy.sh`), then runs the gate (`npm run gate`).
- `npm run backup` — save a dated copy of Dad's database outside the repo (weekly, and before a deploy with a migration)
- `npm run db:migrate` — apply D1 migrations locally
- Local secrets live in `.dev.vars` (git-ignored); copy `.dev.vars.example`. First run: open http://localhost:8787 and set up with your `SETUP_CODE`.

## Layout
- `src/shared/` pure domain logic and contracts used by both sides
- `src/worker/` API, middleware, crypto, cookies
- `src/web/` React screens and components
- `migrations/` D1 SQL, forward-only
- `tests/{unit,api,e2e}/`

## Conventions
- Time comes from `src/worker/lib/clock.ts`, never `Date.now()` directly.
- Timestamps are UTC ISO strings. API errors are `{ error: { code, message } }`.
- Never log or return PINs, hashes, session ids or the invite token.

## Design System
Read DESIGN.md before visual or UI work: it defines the fonts, colors, spacing, and
aesthetic direction. Ask the user before departing from it. When reviewing or QA-ing
UI, flag code that doesn't match DESIGN.md.
