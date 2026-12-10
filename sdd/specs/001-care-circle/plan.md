# Plan — 001-care-circle

> Status: approved 2026-12-06 · Built 2026-12-06
> Every task group cites requirement IDs; every requirement appears in ≥ 1 group.

## 1. Approach
One Cloudflare Worker serves the React PWA as static assets and a Hono JSON API under `/api`.
Circle, members and sessions live in D1. A session is a random opaque id stored in D1 and carried
in a signed HttpOnly cookie; a middleware resolves it to a member on every `/api` call, which is
what makes removal and revocation take effect on the next request. Joining is two steps: the PIN
check returns the member list plus a short-lived HMAC-signed join ticket, and the join call
exchanges the ticket for a session. PIN lockout is counted per phone (a device-id cookie) with a
per-IP ceiling as backstop.

- Rationale: server-side sessions are the simplest way to satisfy "removed member is signed out
  at once" (FR-016) and "last active" (FR-013); D1 reads per request are cheap at family scale.
- Rejected: stateless JWT sessions (cannot be revoked without a denylist, which is a session table
  anyway). Rejected: storing the join step in a server-side table (a signed ticket needs no cleanup).

## 2. Constitution compliance
- Conforms to `tech-stack.md`: TypeScript strict, Hono on Workers, D1 + SQL migrations, React +
  Vite + Tailwind, zod at API boundaries, Vitest workers pool, Playwright, injected clock.
- Deviation: none. The Durable Object (live sync) is not needed until feature 003.

## 3. Files to touch
All new (greenfield).

| Path | Reason |
|---|---|
| `package.json`, `tsconfig.json`, `wrangler.jsonc`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `eslint.config.js`, `.prettierrc`, `.gitignore`, `.dev.vars.example`, `README.md`, `CLAUDE.md` | project skeleton |
| `migrations/0001_care_circle.sql` | circle, member, session, pin_attempt tables |
| `src/shared/types.ts`, `src/shared/schemas.ts`, `src/shared/names.ts`, `src/shared/errors.ts` | contracts, zod schemas, name normalisation, error codes |
| `src/worker/index.ts` | Hono app, security headers, static assets fallback |
| `src/worker/lib/{clock,crypto,cookies,db}.ts` | injected clock, token/PIN hash/HMAC, cookie signing, D1 helpers |
| `src/worker/middleware/session.ts` | session → member resolution, admin guard |
| `src/worker/routes/{setup,invite,members,circle,me}.ts` | endpoints from requirements §7 |
| `src/web/main.tsx`, `src/web/App.tsx`, `src/web/api.ts`, `src/web/styles.css` | app shell, router, API client |
| `src/web/screens/{Setup,JoinPin,JoinName,Members,Invite,NoAccess,TodayPlaceholder}.tsx` | screens |
| `src/web/components/{BigButton,PinInput,Banner,ConfirmSheet}.tsx` | shared large-target components reused by later features |
| `tests/unit/*.test.ts`, `tests/api/*.test.ts`, `tests/e2e/join.spec.ts` | checks |
| `sdd/specs/001-care-circle/notes/mockups.html` | approved screen mockups (input to TG-06) |

## 4. Data & contract changes
- Schema delta (`0001`): `circle(id, recipient_name, time_zone, pin_hash, pin_salt, invite_token UNIQUE, created_at)`;
  `member(id, circle_id, name, name_key, is_admin, created_at, last_seen_at, removed_at)` with a
  unique index on `(circle_id, name_key) WHERE removed_at IS NULL`;
  `session(id, member_id, created_at, last_used_at, revoked_at)`;
  `pin_attempt(key, failures, window_start, locked_until)`.
- Migration plan: `wrangler d1 migrations apply` locally and in production before first deploy.
- Backwards compatibility: none needed (first schema).
- Rollback: before real use, drop and recreate; after, forward-only migrations.
- Secrets: `SETUP_CODE`, `SESSION_SECRET` via `wrangler secret`.

## 5. Task groups

### TG-01 — Project skeleton   [size: M]   [satisfies: CON-003, CON-004]
- **Objective:** A runnable empty Worker + React app with typecheck, lint, unit and e2e harnesses, and git initialised.
- **Inputs:** `tech-stack.md`.
- **Outputs:** skeleton files above; `/api/health` returning ok; security headers incl. `X-Robots-Tag: noindex`; one smoke test.
- **Acceptance:** `wrangler dev` serves a blank page and `/api/health`; all checks green; response carries the noindex header and no third-party requests.
- **Verify:** `npm run typecheck && npm run lint && npm test`
- **Depends on:** —
- [x] complete

### TG-02 — Schema and shared contracts   [size: S]   [satisfies: FR-004, FR-008, NFR-002, NFR-003]
- **Objective:** Migration plus pure helpers: name normalisation/validation, invite-token generator, PIN hashing, zod schemas, error codes.
- **Inputs:** requirements §4, §7.
- **Outputs:** `migrations/0001_care_circle.sql`, `src/shared/*`, `src/worker/lib/crypto.ts`, unit tests.
- **Acceptance:** tests prove token ≥ 128 bits, PIN hash verifies and differs per salt, name rules (trim, case-insensitive key, 1–30 chars, not blank).
- **Verify:** `npm test -- tests/unit`
- **Depends on:** TG-01
- [x] complete

### TG-03 — Setup and sessions   [size: M]   [satisfies: FR-001, FR-002, FR-003, FR-011, FR-012, FR-015, CON-001, CON-002]
- **Objective:** Create the single circle behind the setup code; issue, resolve, roll and end sessions.
- **Inputs:** TG-02 outputs.
- **Outputs:** `routes/setup.ts`, `routes/me.ts`, `middleware/session.ts`, `lib/cookies.ts`, API tests.
- **Acceptance:** setup works once then returns `setup_done`; `/api/me` needs a session; a session unused for 90 days (clock injected) is refused; logout ends only that session.
- **Verify:** `npm test -- tests/api/setup.test.ts tests/api/session.test.ts`
- **Depends on:** TG-02
- [x] complete

### TG-04 — Join by invite link   [size: M]   [satisfies: FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-023, FR-024]
- **Objective:** Invite lookup, PIN check with lockout, join ticket, join as existing or new member.
- **Inputs:** TG-03 outputs.
- **Outputs:** `routes/invite.ts`, API tests incl. concurrency (duplicate name, double submit).
- **Acceptance:** no member names before a correct PIN; 5 wrong PINs lock that phone 15 min; duplicate new name → `name_taken`; invalid token reveals nothing; 21st member refused.
- **Verify:** `npm test -- tests/api/invite.test.ts`
- **Depends on:** TG-03
- [x] complete

### TG-05 — Member and circle management   [size: M]   [satisfies: FR-013, FR-014, FR-016, FR-017, FR-018, FR-019, FR-020, FR-021, FR-022]
- **Objective:** Member list, rename, remove, admin grant/revoke, PIN change, invite view and regenerate.
- **Inputs:** TG-03, TG-04 outputs.
- **Outputs:** `routes/members.ts`, `routes/circle.ts`, API tests.
- **Acceptance:** removed member's next request is refused; old invite link fails after regenerate; existing sessions survive PIN/link change; last-admin and non-admin actions refused.
- **Verify:** `npm test -- tests/api/members.test.ts tests/api/circle.test.ts`
- **Depends on:** TG-04
- [x] complete

### TG-06 — Screens   [size: L]   [satisfies: FR-001, FR-005, FR-006, FR-009, FR-010, FR-012, FR-013, FR-016, FR-022, FR-023, NFR-001, NFR-004]
- **Objective:** Setup, join (PIN → name), members, invite/share and no-access screens on the shared large-target components.
- **Inputs:** approved `notes/mockups.html`; tech-stack §12.
- **Outputs:** `src/web/**`; removal confirmation offers "also change the PIN" [ASSUMED: yes, per open question].
- **Acceptance:** every flow in requirements §8 completes in the browser at 390×844; join is ≤ 4 screens; error messages match §7.
- **Verify:** `npm run typecheck && npm run build`, then manual walk-through in the preview
- **Depends on:** TG-05
- [x] complete

### TG-07 — End-to-end, accessibility, performance   [size: S]   [satisfies: NFR-001, NFR-004, NFR-005, CON-003]
- **Objective:** Automated phone-viewport run of setup → invite → join on a second browser context → remove member, with axe and a Lighthouse pass.
- **Inputs:** `validation.md`.
- **Outputs:** `tests/e2e/join.spec.ts`, Lighthouse result in `notes/`.
- **Acceptance:** e2e green; zero serious/critical axe violations; join screen usable ≤ 2 s on throttled 4G.
- **Verify:** `npm run e2e` (or `PW_CHANNEL=chrome npm run e2e` to use the installed Chrome)
- **Depends on:** TG-06
- [x] complete

## 6. Coverage check
| Requirement | Task group(s) |
|---|---|
| FR-001, FR-002, FR-003 | TG-03 (FR-001 also TG-06) |
| FR-004 | TG-02 |
| FR-005 – FR-010 | TG-04 (FR-005, 006, 009, 010 also TG-06) |
| FR-011, FR-012, FR-015 | TG-03 |
| FR-013, FR-014, FR-016 – FR-022 | TG-05 |
| FR-023, FR-024 | TG-04 |
| NFR-001 | TG-06, TG-07 |
| NFR-002, NFR-003 | TG-02 |
| NFR-004 | TG-06, TG-07 |
| NFR-005 | TG-07 |
| CON-001, CON-002 | TG-03 |
| CON-003 | TG-01, TG-07 |
| CON-004 | TG-01 |

Orphan requirements: none · Orphan task groups: none

## 7. Parallelization
Strictly sequential TG-01 → TG-05. The mockups (input to TG-06) can be reviewed while TG-01–05 are built.

## 8. Risks
| Risk | Likelihood | Impact | Mitigation | Early signal |
|---|---|---|---|---|
| Per-phone lockout bypassed by clearing cookies | medium | PIN guessing by someone holding the link | per-IP ceiling (20 wrong / 15 min) in addition; link itself is 128-bit | repeated `pin_wrong` in logs |
| 6-digit PIN weak if the database leaked | low | PIN recoverable by brute force | PIN only gates joining; rotate PIN + link; documented | — |
| Workers PBKDF2 iteration cap / CPU limit on free tier | **happened** | 100k iterations measured ~26 ms, over the 10 ms free-plan limit | reduced to 10k (~3 ms), see D-012 | PIN check > 10 ms CPU |
| Vitest workers pool + D1 setup friction | medium | slow start | settle in TG-01 smoke test before any feature code | TG-01 overruns |
| iOS Safari cookie eviction after 7 days of no use (ITP applies to script-set storage; server-set HttpOnly cookies are kept) | low | unexpected sign-outs | cookie is server-set; rejoin is 3 taps | family reports rejoin prompts |

## 9. Rollout
- Feature flag: none (first feature).
- Staged enablement: local only until Phase 1 completes, then first production deploy.
- Monitor: Workers logs for `pin_locked`, 5xx.
- Rollback trigger: any 5xx on join/setup in production → redeploy previous version.

## 10. Deviations found while building
| What changed | Why | Spec impact |
|---|---|---|
| PIN hash at 10k PBKDF2 iterations, not 100k | 100k measured ~26 ms CPU, over the free plan's 10 ms | D-012 in decisions.md |
| Session ids stored only as SHA-256 hashes (`session.id_hash`) | a database leak does not hand out live sessions | stronger than NFR-003 asked |
| Added `GET /api/setup/status` | the app needs to know whether to show setup (FR-001) without signing in | requirements §7 updated |
| Phone-lock cookie `cc_device` scoped to `/api/invite` | it is only needed for PIN attempts | none; replaced 2026-12-10 by `cc_phone` for `/api` (FR-056), which also records which members used the phone |
| Member actions sit behind a "Manage" button that opens a sheet (Make admin / Remove admin / Remove), instead of the mockup's inline Remove | FR-019 needed a place, and two buttons do not fit a 390 px row at 18 px text | screen differs from mockup; behaviour unchanged |
| Two tabs (Today, Family), not three | History is feature 008; a tab that leads nowhere was left out | add the tab with 008 |
| Today is a placeholder card | the checklist is feature 003 | replaced in 003 |
| CK-14 measured with Playwright + CDP throttling, not Lighthouse | same throttling profile with no extra dependency | validation.md updated |
