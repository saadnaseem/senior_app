# Requirements — 001-care-circle

> Status: approved · Approved by: owner, 2026-12-06 · Last updated: 2026-12-10 (FR-056 to FR-061, owner chose option B for IMP-001)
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
| FR-002 | WHEN setup is submitted with a valid code, recipient name (1–40 chars), IANA time zone, admin name and PIN, THE system SHALL create the circle and the first admin member and sign that member in. *(Review 2026-12-24, IMP-352: the circle, the first admin and that admin's session are saved as one write; if any part fails nothing is made and setup can be done again.)* | must |
| FR-003 | IF a circle already exists THEN THE system SHALL reject setup requests. | must |
| FR-004 | THE system SHALL provide one invite link per circle containing an unguessable token. | must |
| FR-005 | WHEN a visitor opens a valid invite link, THE system SHALL show Dad's name and a PIN prompt, and SHALL NOT show member names before the PIN is verified. | must |
| FR-006 | WHEN the correct PIN is entered, THE system SHALL list active member names plus an "I'm new" option. | must |
| FR-007 | WHEN the visitor selects an existing name, THE system SHALL sign this phone in as that member, but only on a phone that member has used before (FR-057); one member may be signed in on several phones. *(Amended 2026-12-10, D-028.)* | must |
| FR-008 | WHEN the visitor submits a new name (1–30 chars, unique among active members ignoring case and surrounding spaces), THE system SHALL create a non-admin member and sign them in. | must |
| FR-009 | IF the new name duplicates an active member's name THEN THE system SHALL refuse it and offer to sign in as that member instead. | must |
| FR-010 | IF 5 consecutive wrong PINs are entered from one phone THEN THE system SHALL refuse further PIN attempts from that phone for 15 minutes and say when to retry. | must |
| FR-011 | WHILE signed in, THE system SHALL keep the member signed in on that phone for 90 days after their last use. | must |
| FR-012 | IF a request has no valid session THEN THE system SHALL refuse all circle data and show the "ask for the invite link" screen. | must |
| FR-013 | WHILE signed in, THE system SHALL show the member list: name, admin badge, and last-active time. | must |
| FR-014 | WHEN a member renames themself (same rules as FR-008), THE system SHALL show the new name everywhere, including on past entries. | should |
| FR-015 | WHEN a member taps "Sign out on this phone", THE system SHALL end only that phone's session. | must |
| FR-016 | WHEN an admin removes a member, THE system SHALL end all of that member's sessions, hide them from the join list, and keep their name on past records. | must |
| FR-017 | WHEN an admin sets a new PIN (6 digits), in Invite someone or while removing a member, THE system SHALL require it for all future joins and, in the same write, sign out every phone in the circle except the one it was set on and drop their alert subscriptions; an open screen shows the signed-out screen at once. The form SHALL say so before it is saved, and that those phones get no alerts until they open the invite link and enter the new PIN; the message after it SHALL say to send the link and tell the new PIN. A phone that joins again picks its own name (FR-056) and its alerts go on. *(Owner 2026-12-24, D-044: "if there's a new PIN then disconnect the phones too". Until then sessions were kept.)* *(Review 2026-12-24, IMP-348: the same write also ends every sign-in request made with the old PIN, waiting or already let in but not yet picked up, so no phone gets in after a new PIN without it.)* | must |
| FR-018 | WHEN an admin regenerates the invite link, THE system SHALL make the old link invalid immediately and keep existing sessions signed in. | must |
| FR-019 | WHEN an admin grants or revokes another member's admin permission, THE system SHALL apply it on that member's next request. | should |
| FR-020 | IF an action would leave the circle with no admin THEN THE system SHALL refuse it. | must |
| FR-021 | IF a non-admin attempts an admin action THEN THE system SHALL refuse it. *(018 FR-1830: once an admin has linked Google, admin actions also need Google.)* | must |
| FR-022 | WHEN a signed-in member opens the invite screen, THE system SHALL show the link with copy and share actions. | must |
| FR-023 | IF an invite link is invalid or regenerated THEN THE system SHALL show "This link no longer works — ask the family for a new one" and reveal nothing about the circle. | must |
| FR-024 | IF the circle already has 20 active members THEN THE system SHALL refuse new members, also when several join at the same moment (the count is part of the insert, IMP-250). | could |
| FR-025 | WHILE a PIN is being typed, THE system SHALL show a dot for each digit, not the digit, unless the person taps "Show PIN"; and SHALL check the PIN only when they tap Continue, not by itself at the sixth digit (improvements IMP-002). | must |
| FR-026 | THE system SHALL count each PIN try before checking it, atomically, against the phone (FR-010), its network (20 wrong in 15 minutes; IPv6 counted per /64) and the whole circle (30 wrong in 15 minutes), and SHALL refuse further tries while any of them is locked. A correct PIN resets the phone's count. *(Added 2026-12-07 from code review: parallel or cookieless guesses could get past FR-010.)* | must |
| FR-027 | WHEN a PIN is tried, THE join screen SHALL clear any earlier message and show the server's answer ("That PIN isn't right. 4 tries left."), whatever was shown before; typing clears the message too. (improvements IMP-050) | must |
| FR-028 | "Sign out on this phone" SHALL be a full-size button and SHALL ask first in a sheet ("Sign out on this phone?", what it means, a red "Sign out" and Cancel); nothing happens until they confirm. (improvements IMP-056) *(Review 2026-12-24, IMP-334: IF the sign-out request fails THEN the sheet SHALL stay open and say so, and the phone stays signed in; it never shows the signed-out screen while the server still has it signed in.)* | must |
| FR-029 | (review note) THE setup screen SHALL limit wrong setup codes like PINs (FR-026): 5 per network and 20 in all per 15 minutes, counted before the code is checked, then "Too many tries. Try again in 15 minutes." | should |
| FR-030 | (review note) Every page SHALL carry a Content-Security-Policy that lets only the app's own files run and forbids framing (`frame-ancestors 'none'`). | should |
| FR-062 | (audit 2026-12-10 L-1, L-3, IMP-137) Every page SHALL also carry `Strict-Transport-Security: max-age=31536000; includeSubDomains`, a `Permissions-Policy` that turns off camera, geolocation and payment and allows the microphone for this app's own pages only (017 FR-1710), `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Resource-Policy: same-origin`. The CSP keeps `wss:` in `connect-src` until the live socket is checked on an older iPhone with `'self'` alone. (review 2026-12-11) The copy of the page the app keeps for opening offline SHALL carry the same headers. | should |
| FR-063 | (daily review 2026-12-10) WHILE the invite link is loading, the link box SHALL say "Loading link…" and Share and Copy SHALL say so too, not sit empty and grey. | could |
| FR-064 | (daily review 2026-12-10) A bad invite link SHALL be explained the same way whether or not the phone is signed in: the link isn't valid or a newer one replaced it; ask the family for the latest link. Links do not expire, so the text never says they did. | should |
| FR-065 | (audit 2026-12-10 H-1, IMP-132) Besides FR-010 and FR-026, THE system SHALL count wrong PINs for the whole circle over 24 hours; WHEN 60 is reached, joining SHALL pause for 24 hours, and the family Telegram group and each admin's phones SHALL be told once ("Joining is paused", until when, and that an admin can make a new invite link), with nothing about who tried or from where. The tries-left message SHALL give the lowest of the counters, not only the phone's. A paused phone SHALL read "Too many wrong PINs for this family, so joining is paused until 3:04 PM tomorrow. Ask an admin in the family to help." | must |
| FR-066 | (audit 2026-12-10 L-2, IMP-138) WHEN a request that changes something (any method but GET and HEAD), or the live socket, carries an `Origin` that is not the app's own, THE system SHALL refuse it with 403 `wrong_origin` before anything else. A request with no `Origin` is left to the JSON-only and SameSite rules. | should |
| FR-067 | (audit 2026-12-10 L-6, IMP-139) Every name, note, reason, dose text and unit SHALL be saved without control characters (NUL and the like become a space) and without the characters that flip or isolate text direction (U+202A to U+202E, U+2066 to U+2069). Joiners inside emoji are kept. *(T13 IMP-194: also without invisible or blank-looking characters — zero-width space, word joiner, BOM, soft hyphen, direction marks, Hangul fillers — so "Ali" with a hidden character is the same name as "Ali"; the joiners U+200C and U+200D stay inside text for Urdu, Persian and emoji, but not at either end.)* *(Review 2026-12-24, IMP-344: also dropped: the Arabic letter mark, the combining grapheme joiner, the Khmer invisible vowels and tag characters; a variation selector is kept on screen but ignored when two names are compared.)* | should |
| FR-068 | (review 2026-12-11) A try from a phone or network that is already locked SHALL NOT count toward the circle-wide counters of FR-026 and FR-065, so one phone cannot pause joining for the family by itself. WHEN a circle-wide counter locks, however it was reached, the admins SHALL be told exactly once (FR-065's notice), even if several tries arrive together. WHEN an admin makes a new invite link (FR-018) or sets a new PIN (FR-017), THE system SHALL clear the circle-wide counters, so the family can join again with the new link at once. | must |
| FR-069 | (N18, IMP-268) A request to sign in (FR-058, FR-059) SHALL also say what kind of phone asks ("iPhone", "Android phone", "Computer", from the browser's own description, left out when unknown) and its clock time: "iPhone · 9:10 PM · 5 min ago". WHEN the name is the admin's own THEN it SHALL ask "Is this you on a new phone?", and Let in SHALL say to do it only with that phone in hand. Where the phone is (city) is neither stored nor shown: the owner has not decided. | must |
| FR-070 | (IMP-193) A name someone typed (a member, an item, the person cared for) that has right-to-left letters (Arabic, Urdu, Hebrew) SHALL be direction-isolated wherever it stands beside a time or a number: `<bdi>` in markup, and U+2068 … U+2069 around it in text built as a string (sheet titles, log lines, button names). The time SHALL stay on the side it is written on ("عائشہ · 8:00 AM", never "8:00 · عائشہ AM"). Names with no right-to-left letter are shown unchanged; nothing is added to what is saved (FR-067). | should |
| FR-050 | THE Family screen SHALL have a "This phone" section with a text-size choice (Normal, Larger, Largest). The choice SHALL be kept on this phone only (not sent to the server), applied before the first screen draws, and SHALL scale every text size and the controls with it (Larger 112.5%, Largest 125% of Normal) without sideways scrolling at 390 px (improvements IMP-028). | should |
| FR-051 | THE "This phone" section SHALL also offer Light, Dark or Automatic (default), kept on this phone only. Automatic follows the phone's setting (as before); Light and Dark use DESIGN.md's palettes whatever the phone says (improvements IMP-028). | should |
| FR-052 | THE Family screen SHALL link to a Help screen (`/help`) that says in plain words what Given, Skip, Undo, Change time and Snooze do, how alerts reach phones, and who sees what; it SHALL work for every member and end with a button back to Today (improvements IMP-030). *(IMP-234)* It SHALL also explain Log a reading and its Day field, as-needed medicines and the "Not marked" label, and start with "Back to Family". | should |
| FR-053 | WHEN a signed-in member opens an address the app does not know (a mistyped or old link), THE system SHALL show "Page not found" with a "Go to Today" button, not quietly show Today (improvements IMP-055). | should |
| FR-054 | ON screens 768 px and wider (tablets, computers), THE single column SHALL widen from 480 px to at most 600 px, centred, and the bottom sheets with it; phones keep the 480 px column unchanged. There is still one column (DESIGN.md Layout; improvements IMP-029). | could |
| FR-040 | Taking admin rights from a member, or removing an admin, SHALL be one conditional database write that only succeeds while another active admin remains. IF two admins demote or remove each other at the same moment THEN exactly one SHALL succeed and the other SHALL be refused with `last_admin` (FR-020). (improvements IMP-038) | must |
| FR-041 | THE invite token SHALL NOT appear in any API request address: the join screen SHALL send it in the JSON body of `POST /api/invite/lookup`, `/api/invite/pin` and `/api/invite/join`. The `/api/invite/:token…` paths are removed in the same deploy (client and server ship together; the service worker caches nothing). The page address `/join/<token>` stays: it is served by static assets without running the Worker (`run_worker_first` is `/api/*` only), and every page and API response sends `Referrer-Policy: no-referrer`, so the token is not passed on in a Referer header. (improvements IMP-039) | must |
| FR-035 | WHEN a phone is not signed in, THE screen SHALL give the next steps in plain words: ask someone in the family for the invite link (from Family → Invite someone), open it on this phone and enter the family PIN; and SHALL offer a field to paste an invite link and a button that opens it in the app. A pasted text that holds no `/join/<token>` SHALL get a message under the field, and nothing is opened. (improvements IMP-018) | must |
| FR-036 | THE Family screen SHALL explain the two roles in plain words: everyone can see the chart, mark doses, add readings, change the schedule and share the invite link; admins can also make or remove admins, remove people, change the PIN and make a new invite link. It SHALL say which role the viewer has. (improvements IMP-017) | must |
| FR-037 | WHEN a member taps "Leave the circle" on the Family screen and confirms in a sheet, THE system SHALL remove them (as FR-016: name kept on what they logged, every one of their phones signed out) and show the signed-out screen. IF they are the last admin THEN THE system SHALL refuse with `last_admin` and leave them in; the check and the change are one statement. (improvements IMP-017) | must |
| FR-038 | WHILE the viewer is an admin, each other person's row on the Family screen SHALL show a visible "Remove" button (naming the person to screen readers) next to "Manage"; it opens the remove confirmation (FR-016) directly. (improvements IMP-017) | must |
| FR-055 | (improvements IMP-080, review 2026-12-09) WHEN a signed-in phone opens an invite link THEN the app SHALL check the link: a valid link opens Today; an invalid or replaced link SHALL say "This invite link isn't valid or has expired. Ask the family admin for a new one." with a "Go to Today" button, and SHALL NOT sign the phone out. | should |
| FR-056 | (IMP-001, D-028) THE system SHALL give each phone its own random phone mark (≥ 128 bits) in a server-set, HttpOnly cookie for `/api`, kept 400 days and renewed when used, and SHALL store only its SHA-256. It SHALL record which members have signed in on that phone: at setup, at join, when an admin lets the phone in (FR-059) and when a signed-in phone opens the app (FR-061). The PIN lockout (FR-010) counts tries against the same mark. | must |
| FR-057 | (IMP-001, D-028) WHEN a visitor picks an existing name (from the list, or "Yes, I'm <name>"), THE system SHALL sign the phone in only IF that member has used this phone before; otherwise it SHALL refuse with `phone_not_known` and the join screen SHALL say so and offer "Ask an admin to let this phone in" and "Join as a new member instead". Names this phone has used SHALL be listed first and say "On this phone". *(018 FR-1821: a member with a linked Google account can also sign in with it on a new phone.)* | must |
| FR-058 | (IMP-001) WHEN the visitor asks an admin, THE system SHALL keep one request per phone (the member, this phone, the time) for 24 hours. The phone SHALL show "Waiting for an admin", name the admins, check every 5 seconds while the screen is open, and pick the request up again if the link is reopened on the same phone. A request can only be picked up by the phone that made it. | must |
| FR-059 | (IMP-001) WHILE requests are waiting, THE Family screen SHALL show admins a "Waiting to sign in" section: "A new phone wants to sign in as <name>", when, a "Let in" button that asks first in a sheet ("Only do this if <name> told you it is their phone"), and "Decline". Let in SHALL record the phone for that member; the waiting phone SHALL then be signed in as them on its next check. Decline SHALL tell the phone "An admin said no", with Join as a new member. Non-admins SHALL be refused (`not_admin`). | must |
| FR-060 | (IMP-001) IF the name picked is an admin's THEN the waiting screen SHALL also offer "I'm the owner: use the setup code". The deployment's setup code SHALL sign the phone in as that admin and record the phone, so the last admin can always get back in. Tries SHALL be counted with the setup counters (FR-029). *(018 FR-1840: only while no admin has linked Google.)* | must |
| FR-061 | (IMP-001) Phones signed in before this change SHALL keep working: when a signed-in phone opens the app (`GET /api/me`) THE system SHALL record the phone for its member. A member whose phone was signed out before the release needs an admin to let them in (FR-059). | must |

## 5. Non-functional requirements

| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-001 | Join is quick | link → signed in in ≤ 4 screens and ≤ 30 s for a first-time user | e2e test step count; manual timing |
| NFR-002 | Invite token strength | ≥ 128 bits of randomness | unit test on generator length/alphabet |
| NFR-003 | PIN is never recoverable | PIN stored only as a salted hash; absent from logs and responses | code review + test scanning responses/logs |
| NFR-004 | Accessibility | WCAG 2.2 AA; targets ≥ 48 px; text ≥ 18 px (at high zoom: 003 NFR-220) | axe check in e2e + manual |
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
POST /api/invite/join           {token, joinTicket, memberId | newName} -> session cookie (FR-057: phone_not_known)
POST /api/invite/request        {token, joinTicket, memberId} -> {requestId, adminNames}      (FR-058)
POST /api/invite/request/check  {token, requestId} -> {state} | 201 session cookie           (FR-058)
POST /api/invite/owner          {token, joinTicket, memberId, setupCode} -> session cookie   (FR-060)
GET  /api/members/requests      (admin) -> [{id,memberId,memberName,createdAt,device}]       (FR-059, FR-069)
POST /api/members/requests/:id  {letIn: boolean} (admin)                                     (FR-059)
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
| member_phone | member_id, phone_hash (SHA-256 of the phone mark), created_at (FR-056) |
| join_request | id, member_id, phone_hash, created_at, decided_at (null), decision (null / approved / declined / used) (FR-058), device (null; FR-069) |

| Code | HTTP | User-facing message |
|---|---|---|
| `invite_invalid` | 404 | This link no longer works — ask the family for a new one. |
| `pin_wrong` | 401 | That PIN isn't right. N tries left. |
| `pin_locked` | 429 | Too many tries. Try again at HH:MM. |
| `name_taken` | 409 | Someone is already called that. Is that you? |
| `phone_not_known` | 403 | This phone hasn't been used by <name> before. |
| `request_gone` | 404 | That request has ended. Please start again. |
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
| Cookie cleared | rejoin via link as existing name needs an admin to let the phone in, or the setup code for an admin | FR-057, FR-059, FR-060 |
| New phone picks someone else's name | refused; can ask an admin or join as new | FR-057 |
| Only admin loses their phone | setup code gets them back in as admin | FR-060 |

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
| A new PIN signs every other phone out; a new link keeps sessions (USER, D-044) | A new PIN is set to shut someone out | Keep sessions on both |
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
