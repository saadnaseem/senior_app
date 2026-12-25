# Validation — 001-care-circle

> Status: approved 2026-12-06 · Results filled 2026-12-06 (unit/API: 89 tests, e2e: 4 tests, all passing)
> **How we know it's done.** Every requirement gets ≥ 1 check.

## 1. Definition of done
- [x] All task groups in `plan.md` complete.
- [x] Every row of the traceability matrix has a verdict with evidence.
- [x] `npm run typecheck && npm run lint && npm test && npm run e2e` all green.
- [x] Out-of-scope confirmation passes.
- [x] Spec documents describe what was actually built (see plan.md §10 for deviations).
- [ ] Owner has joined from a real phone via the invite link (local network or deployed).

## 2. Traceability matrix
| ID | Requirement (short) | Task group | Check | Type | Verdict | Evidence |
|---|---|---|---|---|---|---|
| FR-001 | setup screen while no circle | TG-03, TG-06 | CK-03, CK-12 | automated | ✅ | setup.test.ts; e2e setup screen |
| FR-002 | setup creates circle + admin | TG-03 | CK-03 | automated | ✅ | setup.test.ts |
| FR-003 | setup refused once circle exists | TG-03 | CK-03 | automated | ✅ | setup.test.ts |
| FR-004 | one unguessable invite link | TG-02 | CK-01 | automated | ✅ | crypto.test.ts |
| FR-005 | no member names before PIN | TG-04, TG-06 | CK-05, CK-12 | automated | ✅ | invite.test.ts; e2e "no names before PIN" |
| FR-006 | correct PIN lists members | TG-04 | CK-05 | automated | ✅ | invite.test.ts; e2e |
| FR-007 | join as existing, multi-phone | TG-04 | CK-06 | automated | ✅ | invite.test.ts (two phones, one member; the second phone let in by an admin) |
| FR-008 | join as new, name rules | TG-02, TG-04 | CK-02, CK-06 | automated | ✅ | names.test.ts; invite.test.ts |
| FR-009 | duplicate name refused | TG-04, TG-06 | CK-06, CK-12 | automated | ✅ | invite.test.ts (concurrent); e2e duplicate message |
| FR-010 | 5 wrong PINs → 15 min lock | TG-04, TG-06 | CK-07 | automated | ✅ | invite.test.ts (4,3,2,1 → lock → reopen at 15 min) |
| FR-011 | 90-day rolling sign-in | TG-03 | CK-04 | automated | ✅ | session.test.ts (89 d ok, 91 d out, rolling) |
| FR-012 | no session → no data | TG-03, TG-06 | CK-04, CK-12 | automated | ✅ | session.test.ts; e2e no-access screen |
| FR-013 | member list with last active | TG-05, TG-06 | CK-08, CK-12 | automated | ✅ | members.test.ts; format.test.ts; e2e |
| FR-014 | rename self | TG-05 | CK-08 | automated | ✅ | members.test.ts |
| FR-015 | sign out this phone only | TG-03 | CK-04 | automated | ✅ | session.test.ts |
| FR-016 | remove member ends sessions | TG-05, TG-06 | CK-09, CK-12 | automated | ✅ | members.test.ts; e2e removed phone lands on no-access |
| FR-017 | new PIN signs the other phones out | TG-05 | CK-10 | automated | ✅ | circle.test.ts: others 401, the admin's other phone too, their subscriptions gone and this phone's kept, rejoin under the same name; e2e CK-017: the text, an open phone signed out live, old PIN refused, rejoin |
| FR-018 | regenerate link, sessions kept | TG-05 | CK-10 | automated | ✅ | circle.test.ts (incl. old join ticket void) |
| FR-019 | grant / revoke admin | TG-05 | CK-09 | automated | ✅ | members.test.ts |
| FR-020 | never zero admins | TG-05 | CK-09 | automated | ✅ | members.test.ts |
| FR-021 | non-admin refused | TG-05 | CK-09 | automated | ✅ | members.test.ts |
| FR-022 | view / copy / share invite | TG-05, TG-06 | CK-10, MV-4 | automated + manual | ⚠ | Copy link: circle.test.ts + e2e clipboard ✅. Share sheet (MV-4) needs a real phone: not yet run |
| FR-023 | invalid link reveals nothing | TG-04, TG-06 | CK-05 | automated | ✅ | invite.test.ts; e2e made-up link |
| FR-024 | 20-member cap | TG-04 | CK-06 | automated | ✅ | invite.test.ts (21st refused); app-web-dec23.test.ts: two joins at 19 members leave 20 (fails without the count in the insert) |
| FR-050 | text size on this phone | — | CK-180, CK-181 | automated | ✅ | prefs.test.ts; batch8.spec.ts: Largest scales the root, no sideways scroll on Today and a sheet at 390 px, axe |
| FR-051 | light / dark / automatic | — | CK-180, CK-181 | automated | ✅ | prefs.test.ts; batch8.spec.ts: Dark on a light phone, axe |
| FR-052 | Help screen | — | CK-181 | automated | ✅ | batch8.spec.ts: Family → Help, axe, Go to Today; Back to Family, Log a reading, As-needed medicines, Not marked |
| FR-053 | Page not found | — | CK-181 | automated | ✅ | batch8.spec.ts: /no-such-page, axe, Go to Today |
| FR-054 | wider column on tablets only | — | CK-181 | automated | ✅ | batch8.spec.ts: 390 px phone unchanged; 1024 px → 600 px column |
| FR-035 | signed-out next steps, paste link | IMP-018 | CK-035 | automated | ✅ | e2e batch6: steps shown, bad paste refused, pasted link opens Join, axe |
| FR-036 | roles explained | IMP-017 | CK-036 | automated | ✅ | e2e batch6: roles text and "You are an admin" / "You are a member" |
| FR-037 | leave the circle | IMP-017 | CK-037 | automated | ✅ | members.test.ts: member leaves (all phones out, name kept), last admin refused, admin leaves while another admin exists; e2e batch6 leave sheet |
| FR-038 | visible Remove for admins | IMP-017 | CK-036 | automated | ✅ | e2e batch6: Remove button on another person's row opens the confirmation |
| NFR-001 | join ≤ 4 screens, ≤ 30 s | TG-06, TG-07 | CK-12, MV-2 | automated + manual | ✅ | e2e: 3 screens (PIN, name, Today), well under 30 s automated; human timing (MV-2) not yet run |
| NFR-002 | token ≥ 128 bits | TG-02 | CK-01 | automated | ✅ | crypto.test.ts (192-bit invite token) |
| NFR-003 | PIN never recoverable / leaked | TG-02 | CK-01, CK-11 | automated | ✅ | crypto.test.ts; leak.test.ts (responses, logs, raw session id) |
| NFR-004 | WCAG 2.2 AA, 48 px, 18 px | TG-06, TG-07 | CK-13, MV-5 | automated + manual | ✅ | axe: 0 serious/critical on 10 screens; text-size.test.ts; no overflow at 200% zoom width (195 px) |
| NFR-005 | join usable ≤ 2 s on 4G | TG-07 | CK-14 | measured | ✅ | 1,514 ms to editable PIN field under Lighthouse mobile throttling (Playwright CDP, local server); JS 96 kB gz |
| CON-001 | no email / password / SSO | TG-03 | OS-1 | review | ✅ | setup.test.ts (no login/password/SSO routes) |
| CON-002 | one circle per deployment | TG-03 | CK-03 | automated | ✅ | setup.test.ts; DB singleton constraint |
| CON-003 | noindex, no third parties | TG-01, TG-07 | CK-15 | automated | ✅ | headers.test.ts; e2e: noindex header, 0 foreign requests |
| CON-004 | stack per tech-stack.md | TG-01 | CK-16 | automated | ✅ | typecheck + lint clean |
| FR-040 | atomic last-admin check | — | CK-09 | automated | ✅ | members.test.ts FR-040: two admins demoting / removing each other at once → one 200, one `last_admin`, one admin left (both fail on the old code) |
| FR-041 | invite token not in API addresses | — | CK-05, CK-12 | automated | ✅ | invite.test.ts FR-041 (body routes work, old token paths 404); e2e join.spec.ts: no `/api/` request URL or Referer contains the token |
| FR-055 | bad invite on a signed-in phone | IMP-080 | CK-055 | automated | ✅ | review.spec.ts CK-055: bogus link says "isn't valid or has expired" with Go to Today, still signed in; the real link opens Today |
| FR-029 | setup codes limited | review note | CK-029 | automated | ✅ | backlog.test.ts CK-029: the 5th wrong code from one network locks it, then even the right code waits 15 minutes; another network is not blocked |
| FR-056 | phone mark, only its hash kept | IMP-001 | CK-056 | automated | ✅ | claim.test.ts CK-056: HttpOnly, Path=/api, 400 days; member_phone holds only the hash |
| FR-057 | existing name only on a known phone | IMP-001 | CK-057 | automated | ✅ | claim.test.ts CK-057: a stranger gets phone_not_known, the member's own phone signs back in, the list marks On this phone; claim.spec.ts: the screen asks before anything is sent |
| FR-058 | ask an admin, wait, resume | IMP-001 | CK-058 | automated | ✅ | claim.test.ts CK-058: names the admins, only the asking phone picks it up, once; one per phone; ends after 24 h; needs a PIN ticket; claim.spec.ts: a reload keeps waiting |
| FR-059 | admin lets in or declines | IMP-001 | CK-059 | automated | ✅ | claim.test.ts CK-059: decline, non-admins refused, removed member's request gone; claim.spec.ts: Let in sheet, the phone moves on within 10 s; decline shows An admin said no |
| FR-060 | owner gets back in with setup code | IMP-001 | CK-060 | automated | ✅ | claim.test.ts CK-060: setup code signs in as admin; not for members; 5 wrong codes lock |
| FR-061 | phones signed in before keep working | IMP-001 | CK-061 | automated | ✅ | claim.test.ts CK-061: a phone with no record is recorded by GET /api/me and can sign back in |
| FR-030 | CSP and no framing | review note | CK-030 | automated | ✅ | backlog.spec.ts CK-030: the page has the CSP with frame-ancestors 'none'; no CSP errors on Today, History, Trends, Schedule |
| FR-062 | Security headers | audit 2026-12-10 | CK-030 | automated | ✅ | backlog.spec.ts CK-030: HSTS, Permissions-Policy, COOP and CORP on the page; no CSP errors |
| FR-063 | Invite loading | daily review 2026-12-10 | CK-063 | automated | ✅ | dec10-today.spec.ts: placeholder and disabled "Loading link…" while the request is held |
| FR-064 | Bad link text | daily review 2026-12-10 | CK-064 | review | ✅ | `BAD_LINK_TEXT` used by NoAccess and the signed-in Join page |
| FR-065 | Daily PIN cap | audit 2026-12-10 | CK-065 | automated | ✅ | review-dec11.test.ts: counters include a 24-hour circle cap of 60; lockedText words; api review-dec11.test.ts: tries left is the lowest counter, the 60th wrong PIN locks for 24 hours |
| FR-066 | Origin check | audit 2026-12-10 | CK-066 | automated | ✅ | api review-dec11.test.ts: a POST with another site's Origin is 403 wrong_origin; same origin and no Origin pass |
| FR-067 | Hidden characters | audit 2026-12-10 | CK-067 | automated | ✅ | review-dec11.test.ts: cleanText drops U+202E and turns NUL into a space; emoji joiners kept |
| FR-068 | Shared counters and new link | review 2026-12-11 | CK-068 | automated | ✅ | api review-dec11b.test.ts: tries from a locked phone leave the circle counters alone; a lock reached by racing tries still tells admins, once; a new link or new PIN lets the family join at once |
| FR-069 | A request says which phone and when | IMP-268 | CK-069 | automated | ✅ | app-web-dec23.test.ts: device and time, null when the browser does not say, no place in the answer; device.test.ts: the labels; claim.spec.ts: "… · 9:10 PM · just now", "Is this you on a new phone?" and the own-phone words in the sheet |
| FR-070 | Right-to-left names beside times | IMP-193 | CK-070 | automated | ✅ | bidi.test.ts: an Urdu member and item name are isolated in the dose row, the log line, the sheet title and the band; Latin names unchanged. Not looked at on a phone with an Urdu name |

Verdicts: ⬜ not run · ✅ pass · ❌ fail · ⚠ accepted exception (with reason).

## 3. Automated checks
Unit and API checks run with `npm test -- <file>`; tests are named `FR-nnn: <behaviour>`.

| Check | Proves | File | Expected |
|---|---|---|---|
| CK-01 | token is ≥ 22 url-safe chars from a CSPRNG; PIN hash verifies, differs per salt, is not the PIN | `tests/unit/crypto.test.ts` | pass |
| CK-02 | name normalisation: trim, case-insensitive key, 1–30 chars, blank refused | `tests/unit/names.test.ts` | pass |
| CK-03 | setup: wrong code → 401; valid → circle + admin + session; second setup → `setup_done`; exactly one circle row | `tests/api/setup.test.ts` | pass |
| CK-04 | session: `/api/me` 401 without cookie; valid at day 89, refused at day 91 of no use (injected clock); use extends it; logout ends only that session | `tests/api/session.test.ts` | pass |
| CK-05 | invite: valid token → recipient name only; response before PIN contains no member names; unknown/rotated token → `invite_invalid` with no circle data | `tests/api/invite.test.ts` | pass |
| CK-06 | join: existing member from two phones → two sessions, one member; new name creates non-admin; duplicate (case/space variants) → `name_taken`; two concurrent identical joins → one member; expired ticket refused; 21st member refused | `tests/api/invite.test.ts` | pass |
| CK-07 | lockout: 5th wrong PIN → `pin_locked` with retry time; correct PIN during lock still refused; allowed after 15 min; counter resets on success; per-IP ceiling triggers at 20 | `tests/api/invite.test.ts` | pass |
| CK-08 | members: list has name, isAdmin, lastSeenAt; rename self ok; rename to taken name refused; renaming others refused | `tests/api/members.test.ts` | pass |
| CK-09 | removal ends all the member's sessions and hides them from the join list; non-admin → `not_admin`; removing/demoting last admin → `last_admin`; grant/revoke admin applies on next request | `tests/api/members.test.ts` | pass |
| CK-10 | PIN change: old PIN fails, new works, existing sessions still valid; link rotate: old token invalid, new works, sessions valid; any member can read the invite URL | `tests/api/circle.test.ts` | pass |
| CK-11 | no API response body or captured log line contains the PIN or `pin_hash` | `tests/api/leak.test.ts` | pass |
| CK-12 | e2e at 390×844: setup → copy link → second browser context: PIN → "I'm new" → placeholder Today (≤ 4 screens); duplicate-name message; admin removes member → second context lands on no-access screen | `npm run e2e` (`tests/e2e/join.spec.ts`) | pass |
| CK-13 | axe on setup, PIN, name, members, invite, no-access screens: 0 serious/critical | `npm run e2e` | pass |
| CK-14 | Join screen editable ≤ 2 s under Lighthouse's mobile throttling (150 ms RTT, 1.6 Mbps, 4× CPU) applied via Playwright CDP; client JS ≤ 200 kB gz | `npm run e2e` | within threshold |
| CK-15 | every response has `X-Robots-Tag: noindex`; e2e records zero requests to other origins | `tests/api/headers.test.ts`, `npm run e2e` | pass |
| CK-16 | `npm run typecheck && npm run lint` clean under TS strict | — | exit 0 |
| CK-180 | batch 8 logic: text size and theme parsing, intro visits, duplicate names, number format, compact axis labels | `tests/unit/prefs.test.ts`, `names.test.ts`, `measurements.test.ts`, `trends.test.ts` | pass |
| CK-181 | e2e batch 8 at 390 × 844: focus to first error, chips, not found, Help, intro card, text size Largest, Dark, type radios, duplicate warning, urine empty, Trends axis; axe on each | `tests/e2e/batch8.spec.ts` | pass |

## 4. Manual verification script
Seed: fresh local database, `SETUP_CODE` set, `npm run dev`, phone-size browser.

- **MV-1** Open the app → setup screen. Complete it → invite link shown, you are listed as admin.
- **MV-2** In a private window open the link, time yourself: PIN → "I'm new" → name → signed in. Expected ≤ 30 s, ≤ 4 screens.
- **MV-3** Private window: enter a wrong PIN 5 times → lock message with a retry time.
- **MV-4** Invite screen → Copy puts the link on the clipboard; Share opens the phone share sheet (real phone).
- **MV-5** At 200% zoom every screen is usable without horizontal scrolling; every control reachable by keyboard with visible focus.
- **MV-6** As admin remove the second member → removal sheet offers "also change the PIN"; the private window shows the no-access screen on its next action.

## 5. Non-functional verification
| NFR | Tool | Measurement | Threshold | Result |
|---|---|---|---|---|
| NFR-001 | Playwright + stopwatch | screens and seconds, link → signed in | ≤ 4, ≤ 30 s | 3 screens; human timing pending |
| NFR-002 | Vitest | token entropy | ≥ 128 bits | 192 bits |
| NFR-003 | Vitest | PIN / hash occurrences in responses and logs | 0 | 0 |
| NFR-004 | axe + manual MV-5 | serious/critical violations; min target; min text | 0; 48 px; 18 px | 0; 48 px; 18 px |
| NFR-005 | Playwright + CDP throttling | time to editable PIN field | ≤ 2 s | 1,514 ms |

## 6. Edge-case checks
| Case | Check | Expected |
|---|---|---|
| Invite URL opened before any circle exists | CK-05 | `invite_invalid` |
| Same new name submitted concurrently | CK-06 | one member, one `name_taken` |
| Double-tap on join | CK-06 | one member, one session |
| Removed member rejoins with unchanged link + PIN | CK-09 | allowed as a new member |
| Admin removes self with another admin present | CK-09 | allowed, signed out |
| Offline during join | CK-12 (network blocked) | "No connection — try again", nothing saved |
| Blank / over-long name | CK-02 | refused with reason |
| Cookie cleared | CK-06 | rejoin as existing name |

## 7. Regression protection
First feature: nothing existing. From here on, CK-03–CK-10 are the regression suite for auth and must stay green in every later feature.

## 8. Human review checklist
- [ ] Session, PIN and admin-guard code read line by line.
- [ ] Migration `0001` applies cleanly to an empty database.
- [ ] Every error message matches requirements §7 and reads plainly.
- [ ] Focus order, labels and contrast checked on the PIN and name screens.
- [ ] No debug output, TODOs or dead code; no secrets committed.

## 9. Out-of-scope confirmation
- [x] OS-1 No email, password or third-party sign-in exists.
- [x] OS-2 No relationship labels on members.
- [x] OS-3 No per-member PINs or PIN recovery flow.
- [x] OS-4 No second circle can be created.
- [x] OS-5 No notification preferences or membership audit screen.

## 10. Sign-off
| Role | Who | Evidence needed | Date |
|---|---|---|---|
| Owner | you | matrix green + check output + MV-1–6 on your phone | |

## 11. Manual script results (2026-12-06, Claude in the app's browser pane at 375×812)
- MV-1 ✅ setup → invite screen with confirmation, Omar listed as admin.
- MV-2 ⚠ flow done (PIN → "I'm new" → Today in 3 screens); a human first-time timing is still owed.
- MV-3 ✅ wrong PIN shows "That PIN isn't right. 4 tries left."; the full lock is covered by CK-07.
- MV-4 ⬜ needs a real phone (share sheet).
- MV-5 ✅ no horizontal scroll at 195 px width; ⬜ keyboard-only pass not yet done by a human.
- MV-6 ✅ remove sheet offers "Also change the PIN", ticked by default; e2e confirms the removed phone lands on no-access.

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-025, FR-027, NFR-001 | CK-25 | ✅ | tests/e2e/clock.spec.ts: six dots, Show PIN, nothing sent until Continue; each answer replaces the last; link to Today in four screens |
| FR-064 | CK-64 | ✅ | tests/e2e/clock.spec.ts: the same words signed in and out; never "expired" |
