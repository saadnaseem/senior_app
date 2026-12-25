# Plan — 018-google-admin

> Status: approved, 2026-12-23

## 1. Approach
- **Spike first (TG-1800).** On the test app, prove the round trip on a real iPhone with the app
  installed to the home screen, and on Android Chrome: does the redirect to Google come back inside
  the app with the session cookie set? The answer decides whether FR-1855 (code from Safari) is
  built. Also measure the callback's CPU time (NFR-1802). Record the outcome in decisions.md.
- **Own the flow, no auth library.** About 150 lines in `src/worker/routes/google.ts` and
  `src/worker/lib/google.ts`: build the authorize URL, exchange the code at Google's token endpoint
  with `fetch`, verify the ID token with `jose` (`createRemoteJWKSet`, `jwtVerify`). The research on
  2026-12-20 found Lucia and Arctic deprecated and Auth.js in maintenance; Better Auth would bring a
  second user and session model beside ours. `jose` is the one new dependency.
- **Sessions stay ours.** The callback ends in the existing `startSession` (001), with
  `auth_method = 'google'`. No second cookie, no JWT session.
- **Routing.** `/auth/google/*` is added to `run_worker_first` in `wrangler.jsonc`, mounted beside
  `connect` in `index.ts`. The routes are GET navigations, so the JSON and Origin rules for `/api`
  do not apply; `state` is the cross-site check. The link confirmation (FR-1810) is a normal
  `/api` POST from the app after the redirect, so it keeps the Origin check.
- **Linking is two steps.** The callback never links by itself. For intent `link` it stores the
  verified `sub`, email and name in a signed 10-minute cookie and redirects to Family, which shows
  the sheet; `POST /api/me/google/link` reads the cookie and links. For intent `signin` it looks up
  `app_user.google_sub` → member and starts the session, or redirects with `not_linked`.
- **Admin gate.** `requireAdmin` (session.ts) gains the FR-1830 rule: if any admin of the circle is
  linked, the session must be `google` or have `google_confirmed_at` within 30 minutes. One query
  per admin write, read with the member row.
- **CSP.** No change: no Google script, no frame; the redirect is a navigation.
- Time from `clock.ts`; errors as `AppError`; new codes `google_needed`, `google_already_linked`,
  `google_failed`, `google_instead`, `last_google_admin`. How a trip to Google ended comes back as
  `/google?r=…` (`src/shared/google.ts`), which the app turns into the screen it started from.

## 2. Task groups
### TG-1800 — Spike [satisfies: FR-1850, NFR-1802]
- [ ] Google Cloud project, OAuth client (test app's address + `/auth/google/callback` as redirect URI), `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the test app (owner)
- [x] start + callback + a test result page that shows "Signed in as {email}" and whether the chart session came back (2026-12-23, local only: `lib/google.ts`, `routes/google.ts`, `tests/api/google.test.ts` against a stand-in for Google; not deployed)
- [ ] deploy to the test app; try installed iPhone app, iPhone Safari, Android Chrome installed and not (owner)
- [ ] record: returns in app or Safari; cookie kept or lost; CPU ms
### TG-1801 — Data [satisfies: FR-1811, FR-1812, FR-1823, NFR-1805]
- [x] `migrations/0023_google.sql` (0022 is Speak's; neither needs the other), shared types, error codes (2026-12-24)
### TG-1802 — Sign-in flow [satisfies: FR-1801, FR-1802, FR-1850–FR-1854, NFR-1801]
- [x] `lib/google.ts`, `/auth/google/start`, `/auth/google/callback`, `/api/google/finish` (D-050), counters (2026-12-24). The spike's result page is gone
### TG-1803 — Link, unlink, sign in [satisfies: FR-1810–FR-1814, FR-1820–FR-1822]
- [x] link sheet on Family, unlink, the two "Sign in with Google" entry points (2026-12-24)
### TG-1804 — Admin gate and recovery [satisfies: FR-1830–FR-1834, FR-1840, FR-1841]
- [x] `requireAdmin` rule, `google_needed` handling in the app, last-admin checks, setup-code recovery switch-off, README recovery command (2026-12-24)
### TG-1808 — PIN and invites [satisfies: FR-1835–FR-1837] (after TG-1804)
- [ ] random PIN with the easy ones left out, shown once; share text without the PIN
### TG-1805 — Privacy page and Google console [satisfies: FR-1860]
- [x] `/privacy` (`src/web/screens/Privacy.tsx`, opened before the app knows who is signed in), linked from join, setup and Help (2026-12-24)
- [ ] publish the consent screen to Production; brand verification (owner, needs Q3)
### TG-1806 — Code from Safari [satisfies: FR-1855] (only if TG-1800 says so)
- [ ] handoff codes, the entry field, lockout. Not started on purpose: waits for the real-iPhone trial in TG-1800
### TG-1807 — Tests
- [x] API and unit (ID token checks with a test key set, a stand-in for Google's token endpoint and keys), e2e on a third local server with a stand-in for Google's pages: link, sign in, admin gate, family path (2026-12-24)
- [ ] a real sign-in on the test app (owner, with TG-1800)

## 3. Risks
| Risk | Mitigation |
|---|---|
| Installed iPhone app loses the session on the way back from Google | TG-1800 on a real device before anything else; FR-1855 as the fallback |
| The only linked admin loses their Google account | FR-1833 asks for a second admin; FR-1841 owner command |
| A stranger with the link and PIN links their own Google and becomes "the admin" | linking never grants admin (FR-1813); only an admin makes admins (FR-1832) |
| An admin is locked out of admin tools mid-task after the 30 minutes | `google_needed` returns them to the same screen after signing in; nothing typed is lost for one-tap actions |
| Tests cannot call Google | API tests stand in for it in `lib/outbound.ts`; e2e points `E2E_GOOGLE` at a stand-in, and the Worker takes only a `localhost` address there |
| Google brand verification takes weeks | start it in TG-1805 in parallel; the flow works unverified with the three basic scopes |
