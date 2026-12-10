# Requirements — 001-care-circle

> Status: approved · Approved by: owner, 2026-12-06 · Last updated: 2026-12-06
> The **what & why**. Behaviour and constraints only.

## 1. Summary
The owner sets up one care circle for Dad and shares an invite link. Family and the caretaker
open the link, enter the family PIN, pick or add their name, and stay signed in on that phone.
Admins can remove members and change the PIN or link. Everything later (schedule, logging,
alerts) depends on knowing which member is acting.

## 2. Mission & roadmap link
- Serves: JTBD 1–2, principle 4 ("every entry has a name and a time"), decision D-001.
- Roadmap: Phase 1, feature 001.

## 3. User stories
### US-001 — Set up the circle
As the owner I want to create Dad's circle once so that I can invite the family.
- WHEN the owner submits a valid setup code, Dad's name, time zone, own name and a PIN, THE system SHALL create the circle, make the owner an admin member, sign them in and show the invite link.

### US-002 — Join from the invite link
As a family member or caretaker I want to join with just the link, the PIN and my name so that I need no account.
- WHEN a visitor enters the correct PIN on a valid invite link, THE system SHALL show the current member names and an "I'm new" option.
- WHEN the visitor picks a name or adds a new one, THE system SHALL sign them in as that member on this phone.

### US-003 — Manage members
As an admin I want to remove someone and change the PIN or link so that a departed caretaker or lost phone loses access.
- WHEN an admin removes a member, THE system SHALL end all of that member's sessions within 5 seconds of their next request.

## 4. Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-001 | WHILE no circle exists, THE system SHALL offer a setup screen requiring the deployment's setup code. | must |
| FR-002 | WHEN setup is submitted with a valid code, recipient name (1–40 chars), IANA time zone, admin name and PIN, THE system SHALL create the circle and the first admin member and sign that member in. | must |
| FR-003 | IF a circle already exists THEN THE system SHALL reject setup requests. | must |
| FR-004 | THE system SHALL provide one invite link per circle containing an unguessable token. | must |
| FR-005 | WHEN a visitor opens a valid invite link, THE system SHALL show Dad's name and a PIN prompt, and SHALL NOT show member names before the PIN is verified. | must |
| FR-006 | WHEN the correct PIN is entered, THE system SHALL list active member names plus an "I'm new" option. | must |
| FR-007 | WHEN the visitor selects an existing name, THE system SHALL sign this phone in as that member; one member may be signed in on several phones. | must |
| FR-008 | WHEN the visitor submits a new name (1–30 chars, unique among active members ignoring case and surrounding spaces), THE system SHALL create a non-admin member and sign them in. | must |
| FR-009 | IF the new name duplicates an active member's name THEN THE system SHALL refuse it and offer to sign in as that member instead. | must |
| FR-010 | IF 5 consecutive wrong PINs are entered from one phone THEN THE system SHALL refuse further PIN attempts from that phone for 15 minutes and say when to retry. | must |
| FR-011 | WHILE signed in, THE system SHALL keep the member signed in on that phone for 90 days after their last use. | must |
| FR-012 | IF a request has no valid session THEN THE system SHALL refuse all circle data and show the "ask for the invite link" screen. | must |
| FR-013 | WHILE signed in, THE system SHALL show the member list: name, admin badge, and last-active time. | must |
| FR-014 | WHEN a member renames themself (same rules as FR-008), THE system SHALL show the new name everywhere, including on past entries. | should |
| FR-015 | WHEN a member taps "Sign out on this phone", THE system SHALL end only that phone's session. | must |
| FR-016 | WHEN an admin removes a member, THE system SHALL end all of that member's sessions, hide them from the join list, and keep their name on past records. | must |
| FR-017 | WHEN an admin changes the PIN (6 digits), THE system SHALL require the new PIN for all future joins and SHALL keep existing sessions signed in. | must |
| FR-018 | WHEN an admin regenerates the invite link, THE system SHALL make the old link invalid immediately and keep existing sessions signed in. | must |
| FR-019 | WHEN an admin grants or revokes another member's admin permission, THE system SHALL apply it on that member's next request. | should |
| FR-020 | IF an action would leave the circle with no admin THEN THE system SHALL refuse it. | must |
| FR-021 | IF a non-admin attempts an admin action THEN THE system SHALL refuse it. | must |
| FR-022 | WHEN a signed-in member opens the invite screen, THE system SHALL show the link with copy and share actions. | must |
| FR-023 | IF an invite link is invalid or regenerated THEN THE system SHALL show "This link no longer works — ask the family for a new one" and reveal nothing about the circle. | must |
| FR-024 | IF the circle already has 20 active members THEN THE system SHALL refuse new members. | could |
| FR-025 | WHILE a PIN is being typed, THE system SHALL show a dot for each digit, not the digit, unless the person taps "Show PIN"; and SHALL check the PIN only when they tap Continue, not by itself at the sixth digit (improvements IMP-002). | must |
| FR-026 | THE system SHALL count each PIN try before checking it, atomically, against the phone (FR-010), its network (20 wrong in 15 minutes; IPv6 counted per /64) and the whole circle (30 wrong in 15 minutes), and SHALL refuse further tries while any of them is locked. A correct PIN resets the phone's count. *(Added 2026-12-07 from code review: parallel or cookieless guesses could get past FR-010.)* | must |
| FR-027 | WHEN a PIN is tried, THE join screen SHALL clear any earlier message and show the server's answer ("That PIN isn't right. 4 tries left."), whatever was shown before; typing clears the message too. (improvements IMP-050) | must |
| FR-028 | "Sign out on this phone" SHALL be a full-size button and SHALL ask first in a sheet ("Sign out on this phone?", what it means, a red "Sign out" and Cancel); nothing happens until they confirm. (improvements IMP-056) | must |
| FR-029 | (review note) THE setup screen SHALL limit wrong setup codes like PINs (FR-026): 5 per network and 20 in all per 15 minutes, counted before the code is checked, then "Too many tries. Try again in 15 minutes." | should |
| FR-030 | (review note) Every page SHALL carry a Content-Security-Policy that lets only the app's own files run and forbids framing (`frame-ancestors 'none'`). | should |
| FR-050 | THE Family screen SHALL have a "This phone" section with a text-size choice (Normal, Larger, Largest). The choice SHALL be kept on this phone only (not sent to the server), applied before the first screen draws, and SHALL scale every text size and the controls with it (Larger 112.5%, Largest 125% of Normal) without sideways scrolling at 390 px (improvements IMP-028). | should |
| FR-051 | THE "This phone" section SHALL also offer Light, Dark or Automatic (default), kept on this phone only. Automatic follows the phone's setting (as before); Light and Dark use DESIGN.md's palettes whatever the phone says (improvements IMP-028). | should |
| FR-052 | THE Family screen SHALL link to a Help screen (`/help`) that says in plain words what Given, Skip, Undo, Change time and Snooze do, how alerts reach phones, and who sees what; it SHALL work for every member and end with a button back to Today (improvements IMP-030). | should |
| FR-053 | WHEN a signed-in member opens an address the app does not know (a mistyped or old link), THE system SHALL show "Page not found" with a "Go to Today" button, not quietly show Today (improvements IMP-055). | should |
| FR-054 | ON screens 768 px and wider (tablets, computers), THE single column SHALL widen from 480 px to at most 600 px, centred, and the bottom sheets with it; phones keep the 480 px column unchanged. There is still one column (DESIGN.md Layout; improvements IMP-029). | could |
| FR-040 | Taking admin rights from a member, or removing an admin, SHALL be one conditional database write that only succeeds while another active admin remains. IF two admins demote or remove each other at the same moment THEN exactly one SHALL succeed and the other SHALL be refused with `last_admin` (FR-020). (improvements IMP-038) | must |
| FR-041 | THE invite token SHALL NOT appear in any API request address: the join screen SHALL send it in the JSON body of `POST /api/invite/lookup`, `/api/invite/pin` and `/api/invite/join`. The `/api/invite/:token…` paths are removed in the same deploy (client and server ship together; the service worker caches nothing). The page address `/join/<token>` stays: it is served by static assets without running the Worker (`run_worker_first` is `/api/*` only), and every page and API response sends `Referrer-Policy: no-referrer`, so the token is not passed on in a Referer header. (improvements IMP-039) | must |
| FR-035 | WHEN a phone is not signed in, THE screen SHALL give the next steps in plain words: ask someone in the family for the invite link (from Family → Invite someone), open it on this phone and enter the family PIN; and SHALL offer a field to paste an invite link and a button that opens it in the app. A pasted text that holds no `/join/<token>` SHALL get a message under the field, and nothing is opened. (improvements IMP-018) | must |
| FR-036 | THE Family screen SHALL explain the two roles in plain words: everyone can see the chart, mark doses, add readings, change the schedule and share the invite link; admins can also make or remove admins, remove people, change the PIN and make a new invite link. It SHALL say which role the viewer has. (improvements IMP-017) | must |
| FR-037 | WHEN a member taps "Leave the circle" on the Family screen and confirms in a sheet, THE system SHALL remove them (as FR-016: name kept on what they logged, every one of their phones signed out) and show the signed-out screen. IF they are the last admin THEN THE system SHALL refuse with `last_admin` and leave them in; the check and the change are one statement. (improvements IMP-017) | must |
| FR-038 | WHILE the viewer is an admin, each other person's row on the Family screen SHALL show a visible "Remove" button (naming the person to screen readers) next to "Manage"; it opens the remove confirmation (FR-016) directly. (improvements IMP-017) | must |
| FR-055 | (improvements IMP-080, review 2026-12-09) WHEN a signed-in phone opens an invite link THEN the app SHALL check the link: a valid link opens Today; an invalid or replaced link SHALL say "This invite link isn't valid or has expired. Ask the family admin for a new one." with a "Go to Today" button, and SHALL NOT sign the phone out. | should |

## 5. Non-functional requirements

| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-001 | Join is quick | link → signed in in ≤ 4 screens and ≤ 30 s for a first-time user | e2e test step count; manual timing |
| NFR-002 | Invite token strength | ≥ 128 bits of randomness | unit test on generator length/alphabet |
| NFR-003 | PIN is never recoverable | PIN stored only as a salted hash; absent from logs and responses | code review + test scanning responses/logs |
| NFR-004 | Accessibility | WCAG 2.2 AA; targets ≥ 48 px; text ≥ 18 px | axe check in e2e + manual |
| NFR-005 | Join screens load | usable ≤ 2 s on throttled 4G | Lighthouse mobile run |

## 6. Constraints

| ID | Constraint | Source |
|---|---|---|
| CON-001 | No email, password or third-party sign-in | mission non-goals, D-001 |
| CON-002 | One circle per deployment | mission non-goals |
| CON-003 | Pages are not indexable by search engines; no third-party trackers | tech-stack §11 |
| CON-004 | Stack per tech-stack.md (Workers, D1, signed cookie session) | tech-stack.md |

## 7. Interfaces & data (sketch)
```
GET  /api/setup/status          -> {setupNeeded}   (added during build, for FR-001)
POST /api/setup                 {setupCode, recipientName, timeZone, adminName, pin}
POST /api/invite/lookup         {token} -> {recipientName}                                   (FR-041)
POST /api/invite/pin            {token, pin} -> {members:[{id,name}], joinTicket}   (ticket valid 10 min)
POST /api/invite/join           {token, joinTicket, memberId | newName} -> session cookie
GET  /api/me                    -> {member, circle:{recipientName,timeZone}}
GET  /api/members               -> [{id,name,isAdmin,lastSeenAt}]
PATCH /api/members/:id          {name?} (self) | {isAdmin?} (admin)
DELETE /api/members/:id         (admin)
POST /api/circle/pin            {newPin} (admin)
POST /api/circle/invite/rotate  (admin) -> {inviteUrl}
GET  /api/circle/invite         -> {inviteUrl}
POST /api/logout
```
| Entity | Fields |
|---|---|
| circle | id, recipient_name, time_zone, pin_hash, invite_token, created_at |
| member | id, circle_id, name, is_admin, created_at, last_seen_at (null), removed_at (null) |
| session | id_hash (SHA-256 of the cookie's session id), member_id, created_at, last_used_at, revoked_at (null) |

| Code | HTTP | User-facing message |
|---|---|---|
| `invite_invalid` | 404 | This link no longer works — ask the family for a new one. |
| `pin_wrong` | 401 | That PIN isn't right. N tries left. |
| `pin_locked` | 429 | Too many tries. Try again at HH:MM. |
| `name_taken` | 409 | Someone is already called that. Is that you? |
| `not_signed_in` | 401 | Ask a family member for the invite link. |
| `not_admin` | 403 | Only an admin can do that. |
| `last_admin` | 409 | The circle needs at least one admin. |
| `setup_done` / `setup_code_wrong` | 409 / 401 | — |

## 8. Flows
**Join:** open link → PIN → pick name or "I'm new" + name → Today screen.
**Setup:** open app with no circle → setup code, Dad's name, time zone (pre-filled from phone), your name, PIN → invite link shown.
**Alternates:** already signed in + opens link → straight to Today. Removed member's phone → "ask for the invite link" screen.

## 9. Edge cases

| Case | Expected behaviour | Requirement |
|---|---|---|
| No circle yet, visitor opens invite URL | invalid-link message | FR-023 |
| Two people add the same new name at once | first wins, second gets `name_taken` | FR-009 |
| Double-tap on join | one member, one session | FR-008 |
| Removed member rejoins with link + PIN | allowed as a new member unless PIN/link changed (admin is told this on removal) | FR-016, FR-017 |
| Admin removes self while another admin exists | allowed; signed out | FR-016, FR-020 |
| Offline during join | "No connection — try again"; nothing saved | FR-012 |
| Name is only spaces / emoji-only / > 30 chars | refused with reason | FR-008 |
| Cookie cleared | rejoin via link as existing name | FR-007 |

## 10. Reuse
None — greenfield. This feature establishes the session check and error shape reused by all later features.

## 11. Out of scope
- Relationship labels on members (owner chose name only).
- Per-member PINs or passwords; PIN recovery (an admin sets a new one).
- Multiple circles; transferring a circle.
- Notification preferences per member (features 006/007).
- Dad's read-only view.
- Audit screen for membership changes (changes are recorded, viewing comes with 008).

## 12. Decisions made while shaping
| Decision | Rationale | Alternative rejected |
|---|---|---|
| PIN before member names | Link alone must not leak who is in the family | Names shown on link open |
| Pick-from-list identity (USER) | Fewer duplicate members, multi-phone works | Always type name |
| Remove member + change PIN (USER) | Handles departed caretaker / lost phone | Change PIN only |
| PIN or link change keeps current sessions | Avoids locking out the whole family during care | Sign everyone out |
| Setup guarded by a deployment setup code | Stops a stranger claiming a fresh deployment | First visitor becomes admin |

## 13. Assumptions
- [ASSUMED: PIN is exactly 6 digits]
- [ASSUMED: lockout 5 tries / 15 min per phone; 90-day rolling sign-in; 20-member cap]
- [ASSUMED: a removed member's name may be reused by a new member]
- [ASSUMED: anyone signed in may view and share the invite link, not only admins]

## 14. Open questions
| Question | Owner | Needed by |
|---|---|---|
| Should removing a member prompt the admin to change the PIN in the same step? | owner | plan |
