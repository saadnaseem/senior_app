# Requirements — 016-many-circles

> Status: approved 2026-12-23 (owner: "Approve defaults") · Owner asked on 2026-12-20 to "use one domain name
> and have multiple accounts in it, multiple circles in it". Decisions D-038 (many circles
> in one deployment; amends the mission non-goal and CON-002), D-039 (the circle comes from the
> session, not the address) and D-040 (Workers Paid plan; amends D-008). Needs 018.

> **Changed 2026-12-24:** the owner asked that "the database of each Google account will be
> different". §8 replaces the shared database of D-038 with one database per circle (D-048).
> Where §3 to §5 disagree with §8, §8 wins. How it is done waits for the spike and the owner's OK.

## 1. Summary
One deployment, on one domain, holds many care circles. Someone signed in with Google can create a
circle for the person they care for and becomes its admin; they invite family and the caretaker
with that circle's own link and PIN, exactly as today. Each circle is closed to every other: its
chart, members, alerts, Telegram group, AI assistant connections and export. A person with Google
can belong to several circles and switch between them; a caretaker with a PIN belongs to one and
sees no difference. Dad's circle becomes the first circle with all its history.

## 2. Links
D-038, D-039, D-040. Needs 018 (Google accounts, admin gate). Changes 001 (CON-002 one
circle per deployment, FR-001–003 setup, FR-060 owner recovery), 005 (the sweep), 006 (connecting
the Telegram group), 007 (push), 011 (export), 014 (assistant connections). Roadmap "Not now":
"Multiple care recipients / families — revive when a second family wants it".

## 3. Functional requirements

### Creating a circle
| ID | Requirement | Priority |
|---|---|---|
| FR-1601 | A person signed in with Google SHALL be able to create a circle at `/new`: who is cared for, their time zone, the creator's own name, a 6-digit family PIN. The creator SHALL become the circle's first member and a Google-linked admin (018). The setup code SHALL no longer create circles. | must |
| FR-1602 | Who may create a circle SHALL be a deployment setting with two values: `invited` (only Google accounts the operator has put on a list, by email, checked with `email_verified`) and `open` (any Google account). It SHALL start as `invited`. | must |
| FR-1603 | One Google account SHALL be able to create at most 3 circles; a circle SHALL hold at most 20 active members (as today). Over either limit THE app SHALL refuse with plain words. | must |
| FR-1604 | Before a circle is created, THE creator SHALL tick "I am allowed to keep this person's care record here, and I have read the privacy page" (linked). The time and the page's version SHALL be stored with the circle. | must |
| FR-1605 | The signed-out start page SHALL say what the app is in two sentences and offer "I have an invite link" (explains to open the link), "Sign in with Google" and, where FR-1602 allows it, "Start a chart for someone". It SHALL never list or name any circle. | must |

### Which circle a request is for
| ID | Requirement | Priority |
|---|---|---|
| FR-1610 | Every signed-in request SHALL act on exactly one circle: the circle of the session's member. THE server SHALL never take the circle from the address, the request body, a header or a query string (D-039). An invite token and a join ticket SHALL keep naming their own circle for the signed-out join steps only. | must |
| FR-1611 | A record id (item, dose, reading, member, request, connection) that belongs to another circle SHALL be answered exactly as an id that does not exist (`not_found`), never `not_allowed`. | must |
| FR-1612 | A person whose Google account is linked to members in more than one circle SHALL see a switcher on Family ("Dad · Aunt Sara") and at sign-in ("Whose chart?"). Switching SHALL start a session for their member in the chosen circle on this phone and end the old one. | must |
| FR-1613 | Links the app sends (Telegram, push, the evening summary, the invite link) SHALL carry a short circle hint (`?c=`, 8 random characters, not secret, not the circle id). WHEN a signed-in phone opens a link whose hint is for another circle the person belongs to, THE app SHALL ask "Switch to {name}'s chart?"; for a circle they do not belong to it SHALL ignore the hint. | should |
| FR-1614 | The installed app SHALL stay one app for all circles (one name, one icon, `scope` and `start_url` `/`). Its name SHALL not contain "Dad". | must |
| FR-1615 | A PIN member SHALL belong to one circle per phone session. Joining a second circle with another invite link on the same phone SHALL first ask "Leave {name}'s chart on this phone and open {other}'s?". | must |

### Keeping circles apart
| ID | Requirement | Priority |
|---|---|---|
| FR-1620 | No query, live message, alert, summary, export, report or assistant tool SHALL read or write a row of another circle. Every table SHALL either carry `circle_id` or be reachable only through a parent row that does; the alert tables read by the sweep (`alert_sent`, `alert_mute`, `push_subscription`) SHALL carry `circle_id` themselves. | must |
| FR-1621 | PIN, setup and connect-code lockouts SHALL count per circle and per phone or network, never across circles: wrong PINs on one circle's link SHALL never pause joining for another circle. The deployment-wide counter `setup:all` SHALL go. | must |
| FR-1622 | Connecting the family Telegram group SHALL stop listing the bot's recent groups (which would show other families' groups). An admin SHALL get a one-time code of 8 characters, valid for 10 minutes; sending `/connect CODE` in the group SHALL connect that group to that circle. A group SHALL be connected to at most one circle. | must |
| FR-1623 | The per-instance "last circle" shortcut (NFR-208, `lastCircle` in session.ts) SHALL be removed or keyed by session, so no read ever starts against a circle the request has not proved it belongs to. | must |
| FR-1624 | An AI assistant connection (014) SHALL stay bound to one member of one circle; the server name and tool descriptions SHALL use that circle's recipient name, not "Dad". | must |
| FR-1625 | THE operator SHALL have no screen that shows any circle's chart, names or readings. Operator figures SHALL be counts only (circles, members, entries per day, failed sends), from the logs. | must |

### Alerts at scale
| ID | Requirement | Priority |
|---|---|---|
| FR-1630 | The minute sweep (005) and the evening summary (006) SHALL cover every circle, each in its own time zone, with the same timing rules as today. One circle's failure (a bad Telegram group, a slow push) SHALL never delay or stop another circle's alerts. | must |
| FR-1631 | The sweep SHALL find the circles with something to do in one query, not by loading each circle, so a minute with nothing due costs the same for 1 circle or 500. | must |
| FR-1632 | `/api/health` and the stale-sweep banner (tech-stack §13) SHALL keep working per deployment; a circle's own Alerts screen SHALL show that circle's last delivery only. | must |

### Leaving, recovering, deleting
| ID | Requirement | Priority |
|---|---|---|
| FR-1640 | Owner recovery by setup code (FR-060) SHALL be removed. An admin who loses every phone signs in with Google (018 FR-1821). The setup code SHALL have no use in the app after this spec and SHALL be dropped from the docs and secrets. | must |
| FR-1641 | A Google-linked admin SHALL be able to delete the circle from Family → "Delete this chart": the screen SHALL offer the export first (011), ask them to type the recipient's name, tell every member's phone, and close the circle to everyone at once. The data SHALL be kept unreadable for 30 days (an admin can undo by signing in), then erased for good by the sweep, including assistant connections and push subscriptions. | must |
| FR-1642 | A person SHALL be able to delete their Google link and, if they belong to no circle afterwards, their `app_user` row. Their name SHALL stay on entries they made (principle 1: never lose a care event). | must |
| FR-1643 | A circle with no sign-in by anyone for 24 months SHALL be flagged in the operator counts; nothing SHALL be deleted automatically. | could |

### Moving Dad's circle
| ID | Requirement | Priority |
|---|---|---|
| FR-1650 | The migration SHALL keep Dad's circle, its id, members, sessions, phones, schedule, entries, alerts, Telegram group and assistant connections. Nobody in Dad's family SHALL have to sign in again, re-install or re-enable alerts. | must |
| FR-1651 | The migration SHALL run only after at least one admin of Dad's circle has linked Google (018), because FR-1640 removes the setup-code way back in. | must |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-1601 | Isolation | with two circles seeded, every API route, the live socket, the sweep, the summary, export, report and every assistant tool, called as circle A with circle B's ids, returns nothing of B | a two-circle test that walks the route table, so a new route fails the test until it is covered |
| NFR-1602 | Sweep cost | 500 circles with 10 items each: an idle minute ≤ 5 queries; a busy minute within the plan's per-invocation limits | load test on the test app |
| NFR-1603 | Speed | Today, a dose tap and live sync no slower than before for a circle (p95 within 10%) | existing timing checks, before and after |
| NFR-1604 | Data kept | every existing row survives the migration with the same ids; row counts per table equal before and after | migration test on a copy of Dad's database |
| NFR-1605 | Secrets | no circle id, hint, invite token, PIN, email or `sub` in logs; operator counts carry no names | tests read captured logs |
| NFR-1606 | Cost | Workers Paid ($5 a month, D-040); no other paid service | tech-stack §10 check |
| NFR-1607 | PIN hash | PBKDF2 raised from 10,000 to at least 100,000 iterations once on the paid plan (revisits D-012); existing hashes upgraded at the next correct PIN | unit test; stored row check |
| NFR-1608 | Accessibility | WCAG 2.2 AA on the start page, `/new`, the switcher and the delete screen | axe in e2e |

## 5. Data
| Table | Change |
|---|---|
| circle | drop `singleton`; + `hint` (unique, 8 chars), `created_by_user_id`, `consent_at`, `consent_version`, `deleted_at` (null), `purge_after` (null) |
| alert_sent, alert_mute, push_subscription | + `circle_id` (backfilled), indexes led by `circle_id` |
| creator_allow (new) | email_key, added_at (FR-1602) |
| telegram_claim (new) | code_hash, circle_id, created_at, used_at (FR-1622); unique index on `circle.telegram_chat_id` |
| pin_attempt | keys already carry the circle; `setup:*` keys removed |

## 6. Out of scope
- An address per circle (`/c/…` or a subdomain) and custom domains.
- More than one cared-for person inside one circle.
- Paid plans, billing, ads, analytics.
- Agencies or clinics as customers (would bring HIPAA business-associate duties).
- Moving a circle between deployments (export exists; import does not).
- Other languages (still roadmap "Not now").

## 7. Open questions for the owner
| # | Question | Default (approved 2026-12-23 unless marked open) |
|---|---|---|
| Q1 | Open sign-up or invited only at launch (FR-1602)? | Invited only: you add the Google emails of families you know |
| Q2 | The app's public name and domain (FR-1614, the Google consent screen, `/privacy`). "seniorApp" and "Dad's care chart" are both in use today. | Pick before TG-1606; nothing ships to Dad's app under a new name until then |
| Q3 | Does Dad's app move onto the shared deployment, or stay on its own Worker with the shared one beside it? | Moves, after the test app has run two circles for two weeks |
| Q4 | Is $5 a month acceptable (D-040)? The free plan's daily write limit would stop every family at once. | Yes, from the day a second family joins |
| Q5 | Who answers for the data? Opening this to other families makes the operator a provider of a consumer health service (FTC Health Breach Notification Rule; Washington's My Health My Data Act where it applies). A privacy page and consent are in scope here; legal advice is not. | Owner decides before `open` sign-up; `invited` among people you know can go first |
| Q6 | 30 days before a deleted circle is erased (FR-1641)? | 30 days |

## 8. A database for each circle (2026-12-24, D-048)
Each circle's chart lives in a database of its own. A small shared **directory** knows only which
Google account, phone session or invite link belongs to which circle.

| ID | Requirement | Priority |
|---|---|---|
| FR-1660 | Each circle's members, PIN hash, phones, schedule, doses, readings, alerts and activity SHALL be stored in that circle's own database, never in one shared with another circle. | must |
| FR-1661 | THE directory SHALL hold only: Google accounts (018 `app_user`), the circle's id, hint, state and creator, which account belongs to which circle, hashed invite tokens, and the linked Telegram group's id. It SHALL hold no recipient name, medicine, reading, dose or PIN. | must |
| FR-1662 | A request SHALL open one circle's database: the one named in its signed session, or by its invite token when joining. No route SHALL open two. A session that database does not know SHALL be refused, whatever the cookie says. | must |
| FR-1663 | `circle_id` SHALL stay on the tables that have it, and the two-circle isolation test (NFR-1601) SHALL stay the gate, as a second lock. | must |
| FR-1664 | A circle's database SHALL bring itself up to the current version before it answers. A failed update SHALL leave its data as it was, stop only that circle, and raise an operator alert. | must |
| FR-1665 | Each minute every active circle SHALL be swept in its own database (005). One circle's failure SHALL not touch another's. | must |
| FR-1666 | One circle SHALL be restorable to an earlier time without touching any other, by a documented operator command. | must |
| FR-1667 | Deleting a circle (FR-1641) SHALL erase its whole database and its directory rows. | must |
| FR-1668 | `/privacy` SHALL say plainly who can see the data: the family's members, and technically the person who runs the service. It SHALL NOT claim that no one else ever could. | must |

**What this replaces**
| Was | Now |
|---|---|
| FR-1620 "alert tables SHALL carry `circle_id`"; §5's backfill of them | not needed; each database holds one circle |
| FR-1631 and NFR-1602 (one query finds the circles with work) | FR-1665 up to 50 circles; before the 51st, the directory keeps each circle's next wake-up time and only those are woken |
| §5 "drop `singleton`" and the table rebuild | not needed: one circle per database is now true again |
| FR-1650 "the migration" | Dad's rows are copied into his own database, counted and compared; the old database is kept read-only for 30 days |

**What it does not do.** The reminders and alerts need the server to read the chart, so the data is
not locked from the person who runs the service. The database is ours, linked to the Google account;
it is not a file in that account's Google Drive.

| # | Open question | Recommended |
|---|---|---|
| Q7 | One Google account per family, or may two people each link their own as admins? | Each admin uses their own; at least two. A shared Google password hides who did what, and one lockout shuts everyone out |
| Q8 | Is "technically the operator could look" acceptable to say to other families? | Yes, said plainly (FR-1668); Cloudflare access limited to you, with two-step sign-in |
