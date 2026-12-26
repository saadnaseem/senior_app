# Improvements tracker

The working list of fixes and improvements for seniorApp, found by testing the **test app**
(https://seniorapp-test.saad455.workers.dev) on 2026-12-07. We work through it in priority order,
one task at a time, and ship to the test app first and to Dad's app only after the owner says so.

## Rules for using this file

1. **One owner, one task in progress.** Before editing any code for a task, set its Status to
   `in progress`, write your name in Owner (a person, or the Claude session's name) and the date,
   and add a line to the Work log. Two sessions never hold the same task, and never edit the same
   files at the same time. If a task's files overlap a task someone else holds, wait or pick another.
2. **Say how before you start.** Fill in the task's *Plan* (the approach, the files, the spec
   requirement IDs it touches) before writing code. If the plan changes, update it.
3. **Spec first.** `sdd/` is the source of truth (CLAUDE.md). A change in behaviour goes into the
   feature's `requirements.md` (and `DESIGN.md` for visual rules) before the code. Tests are named
   after requirement IDs.
4. **Definition of done.** A task is `done` only when all of these are true, and the Work log says so:
   - the acceptance criteria are met;
   - `npm run typecheck && npm run lint && npm test` passes;
   - it was deployed to the test app (`npx wrangler deploy --env test`) and checked there in a phone-sized browser;
   - the commit is made (only when the owner asked for commits).
5. **Dad's app is last.** Deploying to the production app (`npm run deploy`) needs the owner's
   go-ahead each time. Record each production deploy in the Work log with the commit hash.
6. **Statuses:** `todo` · `in progress` · `blocked` (say on what) · `needs decision` (owner must
   choose; the options are written in the task) · `to be decided` (owner has parked the decision; nobody works on it until they bring it back) · `review` (built, waiting for checks) · `done` · `won't do` (say why).
7. **Priorities:** **P0** must be fixed before the family relies on it (safety, trust, security);
   **P1** next; **P2** later or nice to have. Fix P0 first, smallest and safest first within a level.
8. **Keep it honest.** Never mark a task done that was not verified; write what was not checked.
   Append to the Work log, never rewrite it. New findings go in as new tasks with a source.

**Sources:** `R24` = independent review of 2026-12-24 on `review-dec24` (three code reviews, a local run at phone size, the browser suite) · `D9` = the owner's daily review of 2026-12-09 (pasted in; R2 is its second part, the tester's "Daily senior app test"; C9 is Critiquito's check-off in it) · `U` = owner's test report (2026-12-07) · `B` = browser testing of the test app ·
`C` = code review (read-only bug hunt) · `Q` = second tester's full pass on the test app
(2026-12-07, pasted in by the owner; numbered Q1 to Q4 for its "fix first" bugs). · `A` = independent audit of 2026-12-10
(numbered A-R1 to A-R10 for its health-safety risks, H/M/L for its security findings). · `IA` = "Independent senior app analysis" (pasted in 2026-12-11; High 1–2, Medium, Low, and improvements 1–7) · `D10` = the owner's daily review of 2026-12-10 (pasted in 2026-12-11; numbered D10-1 to D10-19 for its "Worth fixing" list). · `T13` = full test pass and code audit of 2026-12-13 (browser on the test app and a fresh local build, API edge cases, three parallel code reviews). · `T13b` = the owner's UI requests of 2026-12-13 (leaner Today, readings on earlier days, kind colours) and a second pass that evening (live test app at phone size with gstack, and a code review of the new work). · `R23` = independent review of 2026-12-23 (three code reviews: server, shared rules, web) · `B23` = that day's browser run on the test app · `N` = the nightly reviews of 2026-12-13 to 2026-12-22 (pasted in 2026-12-23; N19, W6 and the like are Critiquito's ids).

## Now working on

| Task | Owner | Since |
|---|---|---|
| Nothing in progress. `release-dec25` (2026-12-25) is on the test app and Dad's app and is `main`. Waiting on the owner: lines to strike in `sdd/product/screen-lines.md` (IMP-355), the open decisions, a real-phone check (IMP-240), an uptime monitor and the first real backup. | release-dec25 session | 2026-12-25 |

## Done and left

A snapshot taken 2026-12-07 after the first evening of work. The Status column in the Backlog is
the live record; update this section when a batch lands.

**Shipped 2026-12-07:** everything up to IMP-062 is committed (fdeeb90, merged to `main` as 4858db6 via PR #1) and deployed to both the test app and Dad's app. The status rows below are unchanged.

| | Count | Tasks |
|---|---|---|
| Done (built, gate green, checked on the test app) | 9 | IMP-003, IMP-004, IMP-009, IMP-010, IMP-011, IMP-033, IMP-041, IMP-042, IMP-043 |
| In review (built, some checks still to do) | 3 | IMP-002, IMP-014 (needs a real phone with alerts on), IMP-025 (needs a Telegram bot on the test app) |
| In progress | 2 | IMP-005, IMP-040 (join-ticket part done by fork-2 (QA session); phone-clock part still open and unowned) |
| Needs the owner's decision | 3 | IMP-031, IMP-054, IMP-058 |
| To be decided (parked by the owner 2026-12-07) | 1 | IMP-064 (IMP-001 decided 2026-12-10: option B) |
| Left to do | 42 | P0: IMP-006 to IMP-008 · P1: IMP-012, 013, 015 to 024, 026, 027, 044, 048 to 052, 056 · P2: IMP-028 to 030, 032, 034 to 039, 045 to 047, 053, 055, 057, 059, 060 |

**Order of work.**
1. Finish what is in progress and in review, then commit it as one batch (IMP-002, 003, 004, 010, 011, 014, 025, 033, 040, 041, 042, 043).
2. Add the `deploy:test` script (IMP-048) so the test app cannot go stale again.
3. IMP-001 (who-did-it trust) is parked as to be decided; when the owner brings it back, decide it before other join-flow work, because it changes the flow that IMP-002 and IMP-009 also touch.
4. The rest of P0: IMP-005, IMP-008, IMP-006, IMP-007.
5. P1 dose-safety items: IMP-022, IMP-023, IMP-024; measure IMP-026 on the test app before changing code.
6. Run the checks in IMP-049, then ask the owner before deploying to Dad's app.
7. P1 usability, then P2.

---

## Backlog

### P0 — before real use

| ID | Task | Status | Owner | Source |
|---|---|---|---|---|
| IMP-001 | Trustworthy "who did it": stop anyone picking another member's name | done (option B, D-028; 001 FR-056 to FR-061) | improvements session | U1 |
| IMP-002 | Mask the PIN and remove the auto-submit/Continue clash | done (shipped 2026-12-07) | improvements session | U2 |
| IMP-003 | Doctor-report range: say when the range was shortened; fix phone overflow | done (shipped 2026-12-07) | improvements session | U3, B |
| IMP-004 | Truthful status band: no green check for empty, skipped or not-yet states | done (shipped 2026-12-07) | improvements session | U4 |
| IMP-005 | Confirm and undo for Remove; edit a reading with history kept | done (shipped 2026-12-07) | improvements session | U5 |
| IMP-006 | A complete, findable activity log (doses and readings, who and when) | done (all activity, FR-711/712) | | U6 |
| IMP-007 | Built-in glucose; sane ranges for custom trackers | done (limits + Blood sugar shortcut, FR-1112) | | U7 |
| IMP-008 | Loading indicators instead of empty screens | done (FR-215) | | U8 |
| IMP-009 | PIN lockout can be bypassed with parallel or cookieless requests | done | fork-2 (QA session) | C2 |
| IMP-010 | A dose marked early disappears if its time is changed or the item stopped | done | fork-2 (QA session) | C3 |
| IMP-061 | A phone with stale data taps Given after someone else did: "Not saved" message was wiped by the refresh | done (shipped 2026-12-07) | improvements session | M1 |
| IMP-062 | Open Today never refetches if the live socket dies silently, or at Dad's midnight | done (shipped 2026-12-07) | improvements session | M2, C7 |
| IMP-126 | **After midnight the overdue band mixes last night's open doses with today's** without saying which day | done (003 FR-269) | improvements session (timer) | A-R1 (confirmed in code) |
| IMP-127 | **"Done for today · 13 skipped" when nothing was given**: a remote check reads it as "done" | wording done (003 FR-207) · needs decision (colour) | improvements session (timer) | A-R2 (confirmed in code) |
| IMP-128 | Skip reason is optional, so a mis-tap and a decision look the same in the report | done (003 FR-204) | improvements session (timer) | A-R4 (confirmed in code) |
| IMP-129 | Doctor report: days before an item existed may count as "not marked"; not-marked list not sorted by date | done: lists in date and time order (010 FR-935). Counting days before an item existed did not reproduce: dosesOn gives nothing before the first version (unit test); the audit's "QA midnight pill" was most likely added on Dec 7 with Count today | review-dec11 session

### P1 — next

| ID | Task | Status | Owner | Source |
|---|---|---|---|---|
| IMP-011 | Long unbroken text overflows the screen sideways | done | fork-2 (QA session) | B |
| IMP-012 | Confirm doses marked materially early or late | done (FR-218) | | U9 |
| IMP-013 | Make incomplete alert coverage unmistakable; test alert | done | improvements session | U10 |
| IMP-014 | Sign-out keeps sending Dad's alerts to that phone | review (server drops the phone on sign-out, FR-609 to 611; needs a real phone to check live) | improvements session | C6 |
| IMP-015 | New item with a time already past today: say it starts tomorrow | done | improvements session | U |
| IMP-016 | History: date picker, filters, search; make backfilling discoverable | done (go to a day, backfill hint; All activity filters by what, item and who, 008 FR-722); free-text search left out | improvements session | U |
| IMP-017 | Roles explained; leave the circle; admin remove visible | done | improvements session | U |
| IMP-018 | Signed-out screen is a dead end | done | improvements session | U |
| IMP-019 | Validation errors stay visible after the field is fixed | done (FR-219) | | U |
| IMP-020 | Report date errors do not say the dates are the problem | done | improvements session | U |
| IMP-021 | Notes on BP and urine readings | done | improvements session | U |
| IMP-022 | Late-evening doses vanish from Today at midnight while still alerting | done (FR-217) | | C7 |
| IMP-023 | "Change time" is undo + re-create, not atomic | done (FR-216) | | C4 |
| IMP-024 | Alert stage marked sent before delivery; never retried | done (retry FR-409/410; combined same-time alerts FR-412) | improvements session | C8 |
| IMP-025 | Connecting Telegram pushes the test message to every phone | review (built and API-tested; needs a Telegram bot on the test app) | improvements session | C9 |
| IMP-026 | History/Trends/Report CPU cost on the free plan | done in code (bench: 30-90x faster); CPU on the test app still to read from Workers logs | improvements session | C1 |
| IMP-027 | Secondary text and links larger and darker; separate destructive buttons | done as measured: all text ≥ 18px; one 24px link raised to 48px; no DESIGN.md change | | U |
| IMP-044 | A normal BP row wraps to three lines at 390 px; "11:59 PM" wraps in the time column | done | improvements session | B |
| IMP-048 | No `deploy:test` script: the test app went stale (old build, migration 0006 missing) | done (`npm run deploy:test`) | | B |
| IMP-049 | Check what testing could not see: red overdue state, dark mode on a phone, push and Telegram delivery, print | partly: overdue red band in light and dark checked by e2e (CK-40); real phones, push, Telegram, print still unchecked | | B |
| IMP-050 | Wrong-PIN message is hidden: the screen keeps saying "The PIN is 6 digits" | done (FR-027) | | Q1 |
| IMP-051 | "Dad" is hardcoded in skip reasons and a screen-reader label | done | improvements session | Q2 |
| IMP-052 | Band "Next:" time is sometimes wrong; "All done so far" shown with a dose still to come | done (band bug fixed; one-line wording is the owner's call) | improvements session | Q3 |
| IMP-054 | Extreme readings (260/160, pulse 220) save with no "are you sure?" | done (option A, owner's "build everything" 2026-12-08: typo check only, 004 FR-334) | improvements session | Q |
| IMP-056 | Sign out has no confirmation and is a small 24 px link | done (FR-028) | | Q |

| IMP-065 | Taps feel slow: each dose tap waits for the write, a hub call and a full Today reload in a row; the tapping phone reloads twice; app files are re-checked on every launch | done (shipped 2026-12-08; not yet timed signed-in on a real phone) | improvements session | owner |
| IMP-066 | e2e suite only passes while it is daytime in Karachi: schedule.spec expects 8:00 AM there to have passed, and every later spec depends on it | done (`tests/e2e/zone.ts` picks Dad's zone per run, late morning there) | improvements session | improvements session |
| IMP-067 | App still feels slow: launch asks "who am I" then Today in a row; every tab shows Loading each time; the web app bundles zod for one regex; Today's data takes two rounds of queries | done (003 FR-222) | improvements session | owner |
| IMP-068 | A new item whose time already passed today just "starts tomorrow": no way to count today's dose, and the hint uses the phone's clock, not Dad's (tester: a 2:30 AM item was silently absent) | done (002 FR-132) | improvements session | R1 |
| IMP-069 | Family's "Who can do what" doesn't say that every member can change the schedule and share the invite link, so it reads as admin-only (tester R1 took it as a permissions bug; by design in 001, members can do both) | done (wording, 001 FR-036); limiting schedule edits to admins stays the owner's call | improvements session | R1 |
| IMP-070 | Schedule changes (added, changed, stopped) are on Recent changes but not in All activity | done (008 FR-724) | improvements session | R1 |
| IMP-071 | History's "0 of 13 given" counts the whole day, Trends counts doses due so far: the two don't match and neither says which | done (008 FR-723) | improvements session | R1 |
| IMP-072 | Polish: blank page while the app starts; editing an item flashes "Add an item"; Today never shows Dad's current time and zone | done (003 FR-223, 002 FR-133) | improvements session | R1 |
| IMP-073 | Speed: keep the app's own files on the phone (not Dad's data) so it opens on a weak signal; load History, Schedule, Family and Day on demand and warm them after launch | done (D-023, 003 NFR-205/206) | improvements session | owner |
| IMP-074 | **Stop warning calls a dose already given "still to come"** (a caregiver could give it twice) | done (002 FR-134) | improvements session | D9 blocker |
| IMP-075 | A new item with a passed time still disappears from Today when nobody notices the "start tomorrow" default | done (002 FR-135: no default, Save asks) | improvements session | D9 R2 |
| IMP-076 | Doctor report on a phone: a long note makes a table 1,636 px wide; headers split "Du/e", "Giv/en" | done (010 FR-931: stacked rows on phones) | improvements session | D9, C9 |
| IMP-077 | Alerts-off notice is a plain card on Today and red on Alerts | done (007 FR-613, amber card) | improvements session | D9 |
| IMP-078 | Tab bar is words only | done (003 FR-253, icons above words) | improvements session | D9 |
| IMP-079 | A typed 1,900 mL urine saves with no check (BP has one) | done (004 FR-335, over 1,000 mL) | improvements session | D9 |
| IMP-080 | A bad invite link on a signed-in phone silently opens Today | done (001 FR-055) | improvements session | D9 |
| IMP-081 | Readings are below every dose on Today | done (003 FR-254, Log a reading row) | improvements session | D9 |
| IMP-082 | Mono font spaces numbers ("4 , 630 mL") | done (004 FR-332 note, DESIGN.md) | improvements session | D9 |
| IMP-083 | Trends axis goes to −500k | done (009 FR-841) | improvements session | D9 |
| IMP-084 | Length limits only show after they are passed | done (003 FR-255, live count + maxlength) | improvements session | D9 |
| IMP-085 | Schedule item links "have no accessible names" | won't do: not reproduced; each row link is named by its own text (time, name, details) | improvements session | D9 |
| IMP-086 | Solid red Overdue chips under the red band feel heavy | done (003 FR-251, outlined chip) | improvements session | D9, C9 |
| IMP-087 | Dose counts: "0 of 1 given · 12 still open" vs Trends 6/26 | done (008 FR-723 wording: "so far", "still to do", "Of 26 doses due so far") | improvements session | D9 R2 |
| IMP-088 | No built-in glucose type | done (012 FR-1113: Blood sugar is a choice in "What is it?", saved as Other) | improvements session | D9 R2 |
| IMP-089 | Two items with the same name look the same in "Which item" | done (008 FR-731) | improvements session | D9 R2 |
| IMP-090 | Arabic names show as empty boxes | done in part: font stack falls back to the phone's fonts; a browser with no Arabic font still can't draw it | improvements session | D9 R2 |
| IMP-091 | History has filters but no search box | done (008 FR-725: Search on All activity) | improvements session | D9 R2 |
| IMP-092 | Lag: the Worker runs near the phone (Karachi) and crosses to the Los Angeles database 4–5 times per tap | done (D-024, 003 NFR-207); test 8fb67eac, Dad's app eb7494ef | improvements session | owner |
| IMP-093 | Lag: sign-in check, reads, write and read-back run one after another | done (003 NFR-208) | improvements session | owner |
| IMP-094 | Lag: a tap waits for the server before the row changes | done (003 FR-256) | improvements session | owner |
| IMP-095 | Lag: a tab's first visit waits 0.3 s before asking for its data (React's hold on a screen that waited for its file) | done (003 NFR-209); test 04a461fa, Dad's app d063ee30 | improvements session | owner |
| IMP-096 | Owner: tell medicines, insulin and exercise apart by colour; add Exercise as a kind | done (D-025, 002 FR-136, FR-137, 003 FR-257; Dad's app 9f8caad8) | improvements session | owner |
| IMP-097 | Speed: keep heading and tab bar up during reloads and screen loads; skeleton rows, not a bare loading page | done (003 NFR-210; Dad's app 9f8caad8) | improvements session | owner |
| IMP-098 | Speed: keep a screen's earlier content visible while it refreshes, also after a saved change | done (003 NFR-211; Dad's app 9f8caad8) | improvements session | owner |
| IMP-099 | Speed: reserve space so content does not jump when it arrives | done (003 NFR-212; Dad's app 9f8caad8) | improvements session | owner |
| IMP-100 | Speed: timing marks for app start and screen moves, sent for later checks | done (003 NFR-213; Dad's app 9f8caad8) | improvements session | owner |
| IMP-101 | Review finding 1: undo leaves a trace on the row; undoing someone else's or an older entry asks first | done (003 FR-258; Dad's app ef3df588) | improvements session | owner |
| IMP-102 | Review finding 2: a dose missed last night stays on Today until marked, with a band line | done (003 FR-259; Dad's app ef3df588) | improvements session | owner |
| IMP-103 | Review finding 3: doses first on Today, what needs doing now at the top, buttons in two lines | done (003 FR-264, FR-254 moved; Dad's app ef3df588) | improvements session | owner |
| IMP-104 | Review finding 5: a time moved after it was given says "already given today" and asks first | done (003 FR-260; Dad's app ef3df588) | improvements session | owner |
| IMP-105 | Review finding 6: Today says when nobody at all would be alerted | done (003 FR-263; Dad's app ef3df588); a "turn on alerts" step after joining is not done | improvements session | owner |
| IMP-106 | Review finding 7: the band also names what is due now | done (003 FR-261; Dad's app ef3df588) | improvements session | owner |
| IMP-107 | Review finding 8: the report lists not-marked and late doses, the schedule and its changes | done (010 FR-921, FR-922; Dad's app ef3df588) | improvements session | owner |
| IMP-108 | Review finding 9: early reading asks first; undoing a check removes its reading; "Done" chip on checks | done (003 FR-262; Dad's app ef3df588) | improvements session | owner |
| IMP-109 | Review finding 10: the family's own BP alert limit, off by default | done (004 FR-340, D-026; Dad's app ef3df588) | improvements session | owner |
| IMP-110 | Kind tag repeats the name ("Insulin Insulin"): show the icon and colour only | done (003 FR-257, 002 FR-137, D-027; Dad's app 9c5d5b6d) | improvements session | owner |
| IMP-111 | A dose not due yet has the same solid Given as a due one | done (003 FR-265) | improvements session | review notes |
| IMP-112 | Today has two ways to add each reading (Log a reading and each section's Add) | done (003 FR-266) | improvements session | review notes |
| IMP-113 | "you 9:00 PM day before" takes 3 lines in the time column | done (003 FR-267) | improvements session | review notes, owner screenshot |
| IMP-114 | Tab words nearly touch at Largest | done (003 FR-268) | improvements session | review notes |
| IMP-115 | Alerts are off after joining and nothing offers them | done (007 FR-614: "Get alerts on this phone?" after joining) | improvements session | review finding 6 |
| IMP-116 | History's "3 of 4 given so far · 2 still to do · 1 skipped" is hard to add up | done (008 FR-723: "6 doses: 3 given, 2 to come") | improvements session | review notes |
| IMP-117 | The 2-hour alert does not say it is the last | done (005 FR-413) | improvements session | review finding 2 |
| IMP-118 | No Content-Security-Policy or frame-ancestors | done (001 FR-030) | improvements session | review notes |
| IMP-119 | Setup code has no limit on tries | done (001 FR-029) | improvements session | review notes |
| IMP-120 | The sweep sends to each phone one after another | done (pushes go out at once) | improvements session | review notes |
| IMP-121 | Help: alert timing, the PIN lock remedy, phone text settings | done (Help: Alerts, Who sees what, This phone) | improvements session | review notes |
| IMP-122 | DESIGN.md still says buttons are ink | done (DESIGN.md Button) | improvements session | review notes |
| IMP-123 | Snooze can be repeated without limit and delays the family alert | needs decision: A. at most 2 snoozes per dose; B. a snooze never delays the 30-minute overdue alert; C. leave as is | | review notes |
| IMP-124 | "Count today" does not say alerts start at once | done (002 FR-138) | improvements session | review notes |
| IMP-063 | No offline banner: you only learn you're offline after tapping (the tap is refused, never lost) | done (FR-220) | | M5 |
| IMP-130 | A reading started at 11:59 PM saved at 12:00 AM under the next day | done (004 FR-342): the sheet keeps the day it was opened on and names it when it is not today. Not reproduced at a real midnight; e2e fakes the next day | review-dec11 session
| IMP-131 | Push subscribe accepts any https:// URL (localhost, IP addresses, any host) | done for new subscriptions (007 FR-615); send-time check waits for the owner | | A M-3 (confirmed in code) |
| IMP-132 | PIN guessing ceiling: no daily cap or admin notice; "tries left" shows only the phone's count | done (001 FR-065): 60 wrong PINs a day for the whole circle pause joining for 24 hours, the Telegram group and admins' phones are told once, tries left is the lowest counter | review-dec11 session
| IMP-133 | Anyone with link + PIN joins as a new member with no admin approval | needs decision | | A M-1 (by design, D-028) |
| IMP-134 | Every member can read the invite link, export everything, stop medicines and delete readings | needs decision | | A M-2 (by design, D-009) |
| IMP-135 | Doses still unmarked after the 2-hour alerts: no further escalation or daily summary | needs decision | | A-R3 |
| IMP-136 | Insulin given early gets the same "check this is the right dose" prompt as a vitamin | done (003 FR-273): Insulin items (and names that say insulin) given early show the last dose and dose text, Cancel first. A per-item high-alert flag is not built | review-dec11 session
| IMP-137 | Missing headers: HSTS, Permissions-Policy, COOP, CORP; CSP allows any `wss:` host | done (001 FR-062; `wss:` kept until an older iPhone is checked) | | A L-1, L-3 (confirmed in `public/_headers`) |

### P2 — later

| ID | Task | Status | Owner | Source |
|---|---|---|---|---|
| IMP-028 | Text-size setting; manual light/dark switch | done | improvements session | U |
| IMP-029 | Use the width on tablets and desktops | partly done (600 px column from 768 px); two-column tables not done (DESIGN.md single column) | improvements session | U |
| IMP-030 | Help / first-time onboarding for new members | done | improvements session | U |
| IMP-031 | Insulin units, injection site, linked glucose | needs decision | | U |
| IMP-032 | Warn on a duplicate item name | done | improvements session | B |
| IMP-033 | Tiny negative custom values show as "-0" | done | fork-2 (QA session) | B |
| IMP-034 | Spring-forward gap merges times into one dose | done | improvements session | C5 |
| IMP-035 | Snooze late in the 2-hour window never sends "snooze over" | done | improvements session | C10 |
| IMP-036 | BP check at 23:30 taken after midnight cannot be linked | done | improvements session | C11 |
| IMP-037 | Undo/snooze can report 404 after succeeding | done | improvements session | C12 |
| IMP-038 | Last-admin check is not atomic | done | improvements session | C13 |
| IMP-039 | Invite token appears in Cloudflare request logs | done (token moved into request bodies; page URL logging outside the Worker not checked) | improvements session | C14 |
| IMP-045 | After a failed form submit, focus stays on the button, not the first error | done | improvements session | B |
| IMP-046 | Urine total says "from 0 entries" when nothing is logged | done | improvements session | B |
| IMP-047 | DESIGN.md says three tabs; the app has four | done | improvements session | B |
| IMP-053 | Numbers formatted inconsistently ("4250 mL" vs "4,250 mL"); large values garble Trends axis labels | done | improvements session | Q, B |
| IMP-055 | A bad link quietly lands on Today instead of a "not found" page | done | improvements session | Q, B |
| IMP-057 | Status chips (Given, Later, Skipped) differ mostly by subtle colour | done | improvements session | Q |
| IMP-058 | In-row buttons 48 px → 56 px; bolder amber/red overdue badge | needs decision | | Q |
| IMP-059 | Add item: unselected type options need real radio circles | done | improvements session | Q |
| IMP-060 | Relabel BP fields "Systolic (top) / Diastolic (bottom)" | done | improvements session | Q |
| IMP-041 | Dark-mode band: white on green was 4.0:1; empty PIN box outline 1.3:1 | done | fork-2 (QA session) | B (axe) |
| IMP-042 | "No connection" message stays after the phone is back online | done | fork-2 (QA session) | B |
| IMP-043 | Stop warning lists latest-version times instead of today's | done | fork-2 (QA session) | C |
| IMP-040 | Small items: join ticket after PIN change; phone clock in Report/ItemForm | done | improvements session | C15 |
| IMP-125 | Clear leftover test data from the test app (items "ZZ …", "ZZ Race pill", "QA …"; members "QA Race B", "QA Bot 🤖", "QA Tester") | done 2026-12-11 (owner: "Yes, clear it"): by database edits on the test app only, the way the app does it: 13 items stopped with stop versions, 10 readings and 4 entries marked removed, QA Tester, QA Bot and QA Race B removed and their 16 sessions ended; all stays in history. Kept: saad, Paracetamol, telenol | review-dec11 session
| IMP-138 | No Origin check on writes or on the live socket | done (001 FR-066) | review-dec11 session
| IMP-139 | Control and direction-flipping characters (NUL, U+202E) accepted in notes and names | done (001 FR-067): stripped rather than refused, so pasted text with hidden marks still saves | review-dec11 session
| IMP-140 | Session idle timeout and device list; invite link expiry; purge of removed readings | needs decision | | A L-4, L-5, L-7 |
| IMP-141 | Trends: average includes extreme readings; no reading count or median; no target band | count and median done (009 FR-843) · needs decision (target band) | review-dec11 session
| IMP-142 | "Recent changes" holds schedule changes only and shows "7 min ago" with no clock time | done (002 FR-146) | review-dec11 session
| IMP-143 | `/history/2026-02-31` shows a "March 3" heading (the server refuses the date) | done (008 FR-732: "That date isn't valid", no request) | | A-R10 (partly confirmed) |
| IMP-144 | Audit copy and layout notes (wording, labels, Undo placement, quick log) | can-do parts done (2026-12-25: plural band copy, 003 FR-269; the rest were already built) · the parts that reverse a decision need the owner | | A UX |
| IMP-145 | Audit says text 11–13 px, row buttons 28–30 px, tab bar covers rows: re-measure | done: re-measured on 2026-12-11 at 390 and 1280 px, Normal and Larger, on Today, Schedule, History and Family: smallest text 18 px (20 at Larger), row buttons 48 px (54 at Larger), the tab bar never covered the last button. The audit's numbers are not reproduced. The tab bar now scrolls with the page under 480 px tall (003 FR-274). Larger by default stays IMP-159 | review-dec11 session

---

---

## Release test matrix (run before every release)

Run each row against the **test app**, after the deploy that will go to Dad's app and before
`npm run deploy`. Use two members (two browsers, or the browser plus `curl` with its own cookie
jar), and write the date, build version and result in the Work log. A row that fails gets a task;
it must be fixed or explicitly accepted by the owner before production. Source: the owner's
matrix (source `M`, 2026-12-07). Its section 2, the interactive accessibility checklist, was cut
off in the paste and is still to be added.

| # | Area | Scenario | Expected safe behaviour | How to run it | Last result (2026-12-07) |
|---|---|---|---|---|---|
| M1 | Double-dose race | Two members tap Given on the same dose within 2 s; also one phone with a stale screen taps after the other already did | One record only; the slower phone is told who gave it and when, and that its tap was not saved | `Promise.all` / parallel `curl` from two sessions; for the stale case freeze `/api/today` in one tab (e2e CK-35 does this) | **Server pass**: 1 record, 409 "QA Race B already recorded this at 9:57 PM". **UI fail → IMP-061**: the message was cleared by the refresh a moment later. Fixed; e2e green |
| M2 | Stale tab | Tab open for hours while another member logs | Screen catches up without a reload; never shows an old "Due now" | Write from `curl`, watch the open tab; background then foreground the tab | Live update in 344 ms; refresh on return to the tab exists. **Gap → IMP-062**: a silently dead socket or Dad's midnight left an old list. Fixed (refetch every minute while visible, and on day change) |
| M3 | Time zone and DST | Viewer in another zone; DST changes; midnight | Times follow Dad's zone; no dose dropped or doubled | Unit tests in `tests/unit/tz*`; a viewer zone via Playwright `timezoneId`; dates 2027-03-14 and 2027-11-07 in America/Los_Angeles | Times anchor to Dad's zone (checked in code, and the API returns Dad's zone and UTC instants). **Not run**: a viewer in another zone in a real browser. **Known fails**: two times inside the spring-forward hour merge into one dose (IMP-034); late-evening doses leave Today at midnight while still alerting (IMP-022). Fall-back hour is fine |
| M4 | PIN and invite | 10+ wrong PINs fast, with and without the device cookie; made-up link; PIN in storage, URL or console | Lock after 5; parallel and cookieless guesses still counted; link can be revoked; PIN never stored or logged client-side | `curl` loop with a cookie jar, then parallel cookieless; inspect `localStorage`, `sessionStorage`, `document.cookie`, console | **Pass**: locked at the 5th wrong try for 15 min, right PIN refused while locked; cookieless guesses each counted (network cap, IMP-009); bad link reveals nothing; no PIN in storage, URL, console; session cookie is HttpOnly. Open question → IMP-064 (links never expire) |
| M5 | Offline | Tap Given / Add with no connection | Clear warning; the action is refused with a retry prompt or queued visibly, never lost silently | Make `fetch` fail in the page, or Playwright `setOffline` (e2e join test does this) | **Pass on safety**: "No connection — try again.", dose stays open, nothing saved. **Gap → IMP-063**: no banner before the tap |
| M6 | Accidental tap | Wrong dose marked; wrong reading saved | Undo right there; a way to fix it later from History | Mark then Undo on Today; History day page Undo; Remove a reading | Dose Undo on the row and on any day page for 30 days: **pass**. Readings: Remove now asks first (IMP-005 part 1); undo and edit of a reading still missing (IMP-005) |

### IMP-061 Refused dose: "Not saved" warning wiped — P0 · done
**Problem.** Phone A shows a dose as open (stale screen, or the two taps cross). B records it. A taps Given: the server refuses (409, names B), Today shows the message, then reloads, and the successful reload cleared it a moment later. The day page cleared every action error the same way.
**Fix.** Load errors and action errors are separate: a refresh only clears its own error; an action's error stays until the next action. The refused message is now "Not saved: B already recorded this at 9:57 PM. Check with them before giving Insulin 8:00 PM again." (`failedMessage` in `src/web/api.ts`). Spec 003 FR-206. Unit test `tests/unit/dose-failure.test.ts`; e2e CK-35 freezes the guest's data, has the owner mark, taps on the guest, and checks the warning survives a live refresh.

### IMP-062 Safety refetch on Today — P1 · done
**Fix.** Spec 003 FR-214: while visible, Today refetches once a minute even when the socket looks up, and immediately when Dad's care date changes (checked every 20 s tick). One small request a minute per open phone. Does not change IMP-022's other half (the sweep still alerts for yesterday's open doses after midnight).

### IMP-063 Offline banner — P1
**Plan.** Show "No connection. Nothing you tap will be saved until it is back." at the top of every screen while `navigator.onLine` is false or the last request failed with no connection; clear it on the next successful request. `src/web/components/Screen.tsx`, a small store in `src/web/api.ts`. Spec 003.

### IMP-064 Invite links never expire — P2 · to be decided
Links last until an admin makes a new one (001 FR-018). The matrix asks for "expire or can be revoked": revoking works. Owner chooses: (A) keep as is; (B) links expire after N days and the admin gets a new one from Invite.

## Task details

### IMP-001 Trustworthy "who did it" — P0 · done (owner chose B, 2026-12-10)
**Problem.** Anyone with the link and the shared PIN can tap an existing member's name and log as
them. In testing, entries appeared under "QA Tester" that the tester did not make. For insulin,
"who gave it" must be trustworthy.
**Options (owner to choose):**
- A. *Personal PIN per member.* Joining as an existing name asks for that person's own 4–6 digit PIN, set when they first join. Strongest; one more thing to remember.
- B. *Claim once.* An existing name can only be picked on a phone that already belonged to that person; anyone else must "Join as a new member" or ask an admin to approve. Less to remember, weaker.
- C. *Admin approval.* New phones choosing an existing name wait until an admin taps Approve.
**Acceptance.** A second phone cannot log under an existing member's name without that member's credential (or approval); 001 spec updated.
**Note.** 001 `requirements.md` currently lists "per-member PINs or passwords" under *Not in scope*, so any option here is a change to an approved spec.
**Decision (2026-12-10).** Owner chose B (D-028). Built as 001 FR-056 to FR-061: a phone mark per phone, names only on phones they have used, "Ask an admin" with a waiting screen, Let in or Decline on Family, the setup code for an admin who has lost every phone, and phones already signed in keep working.

### IMP-002 Mask the PIN — P0
**Problem.** The PIN digits show while typing; the screen submits by itself at six digits while still showing Continue.
**Plan.** Draw dots in the six boxes (the real input stays numeric, one field); add a "Show PIN" toggle. Remove the auto-submit on Join so Continue is the one way forward. Files: `src/web/components/PinInput.tsx`, `src/web/screens/Join.tsx`; spec 001.
**Acceptance.** Digits never visible unless "Show PIN" is on; nothing submits until Continue.

### IMP-003 Doctor-report range — P0 · done
**Problem.** "30 days" looked selected but From/To both said 7 December. Cause: the chart started on
7 December, so every preset is clamped to the start date without saying so. A family could send a
one-day report thinking it covers a month. Also on a phone the report is wider than the screen
(table columns and long skip reasons), so it scrolls sideways.
**Plan.** When a preset or date is clamped to the chart start, show a plain message ("The chart
started on 7 Dec, so this report covers 1 day.") and print the number of days in the report heading.
Make the doses table fit 390 px (wrap the header, let names wrap) and break long words in reasons.
Files: `src/web/screens/Report.tsx`; spec 010 FR-901/FR-902.
**Acceptance.** Picking 30 days on a 1-day-old chart says it covers 1 day; heading states the day count; no sideways scroll at 390 px.

### IMP-004 Truthful status band — P0
**Problem.** Green check for "Nothing scheduled today", "Nothing due yet" and "All done for today" when the only dose was skipped.
**Plan.** Add a neutral band tone (surface, ink text, info icon, no check). Green with a check only when at least one dose was given and nothing was skipped or left open. Wording: "Nothing scheduled today", "Nothing due yet", "Done for today · 1 skipped". Files: `src/shared/today.ts`, `src/web/screens/Today.tsx`; spec 003 FR-207; DESIGN.md band component.
**Acceptance.** Unit tests per wording; empty / only-later / any-skipped never green.

### IMP-005 Remove needs confirm + undo; edit readings — P0
**Problem.** BP, urine and custom readings vanish on one tap of Remove; no edit.
**Plan.** Confirmation sheet naming the reading ("Remove 121/81 at 9:15 PM?"), then an Undo message for a few seconds; Edit = remove + add in one request, both kept in the log. Spec 004/008.

### IMP-006 Complete activity log — P0
**Note.** Each day's page already has "Everything recorded this day" (given, undo, skip, readings added and removed, with who and when). Gaps: it is at the bottom of the day page and easy to miss; there is no cross-day feed.
**Plan.** Add an "All activity" list (newest first, paged) reachable from History, and a link to it from Recent changes. Spec 008.

### IMP-007 Glucose and custom ranges — P0
**Problem.** A custom glucose tracker accepted −5 mg/dL; no built-in glucose.
**Plan.** Built-in "Blood sugar" kind (mg/dL, 20–600, integer); custom items get optional min/max set by the person who adds them. Spec 004/012; migration.

### IMP-008 Loading indicators — P0
**Problem.** Screens show headings and an empty body while loading, which can read as "nothing due".
**Plan.** One shared "Loading…" message (text, not just a spinner) in `Screen` while data is null; an error with Retry if loading fails.

### IMP-009 PIN lockout bypass — P0 (security)
**Problem.** Lock check, verify and failure count are separate D1 calls; parallel requests all pass, and increments are lost. A client that sends no device cookie gets a new device each time, leaving only the per-IP limit.
**Plan.** Count attempts atomically (`UPDATE … SET failures = failures + 1 … RETURNING`) before verifying; add a per-circle cap (e.g. 50 wrong PINs per hour locks joining for the circle and tells admins). Prune old attempt rows. Spec 001 FR-010.

### IMP-010 Early-marked dose orphaned — P0 (medication safety)
**Problem.** Insulin 20:00 marked Given at 19:40; at 19:45 the time is changed to 21:00 ("Start now") or the item is stopped. The record drops out of Today, History counts, the report and doses.csv, and a new open 21:00 dose starts alerting, inviting a second injection.
**Plan.** When an edit or stop would drop a dose that already has a record today, keep that dose for today (the change applies to the remaining open times only), and say so in the change question. Server-side, not just in the form. Spec 002/003.

### IMP-011 Sideways overflow — P1
Long words (names, units, notes, reasons with no spaces) push Today, a day page, Trends tables and the report wider than the screen. Add `break-words`/`overflow-wrap:anywhere` to text cells and make tables scroll inside their own box.

### IMP-012 to IMP-040
Short descriptions are in the backlog table; each gets a Plan section here when it is picked up.
Code-review details (file and line) are in the session notes of 2026-12-07 and are copied in when the task starts.

The sections below copy those code-review and browser-test notes in now, so they are not lost with
the session. File and line numbers are as of commit b118623. "Not reproduced" means found by
reading the code, not seen on the test app.

### IMP-014 Sign-out keeps the phone's alerts — P1
**Problem.** Logout never removes the phone's push subscription (`src/web/screens/Family.tsx:108-115`, `src/worker/routes/me.ts:23-26`). The phone keeps getting Dad's dose alerts. If someone else then joins on it, pushes are still attributed to the previous member, so End alarm does not silence it. `pushState()` in `src/web/push.ts:29-41` says "on" whenever the browser holds a subscription, whatever the server has. Not reproduced.
**Plan.** Sign-out unsubscribes first (spec 007 FR-608). Then make the Alerts screen compare the browser's subscription with the server's list, and handle `pushsubscriptionchange` in `public/sw.js`.
**Acceptance.** After sign-out the `push_subscription` row is gone; Alerts shows "off" when the server has no matching subscription.

### IMP-022 Late-evening doses vanish at midnight — P1
**Problem.** Today is strictly the current care date (`src/worker/routes/today.ts:24-31`), but the alert sweep also covers yesterday (`src/worker/lib/alerts.ts:52-55`). An unmarked 22:30 insulin leaves Today at 00:00, the band can go green, and "still not marked" alerts continue until 00:30 and open a screen where the dose is not listed. An open Today screen also never refetches at rollover (`src/web/screens/Today.tsx:73-77`). This matches 003 FR-201 as written, so it is a spec gap. Not reproduced.
**Plan.** Spec 003 first: Today also lists yesterday's doses that are still open and inside the 2-hour alert window, under a "Still open from yesterday" heading, and the band counts them. Refetch when the care date changes.
**Acceptance.** An unmarked 23:30 dose is on Today, red, at 00:10; marking it there records it on yesterday's date.

### IMP-023 "Change time" is not atomic — P1
**Problem.** The client undoes the record, then posts a new one (`src/web/screens/Today.tsx:142-160`, `src/web/screens/Day.tsx:83-92`). If the second request fails, a given dose is left open and alerts resume. Not reproduced.
**Plan.** One server route that changes `givenAt` on the live record in a single D1 batch, logging the old and new time. Spec 003/008.
**Acceptance.** A failed change leaves the original record untouched; the day log shows one "changed time" line.

### IMP-024 Alert marked sent before delivery — P1
**Problem.** The `alert_sent` claim is written before `deliver` (`src/worker/lib/alerts.ts:87-110`). If Telegram or push fails, that stage is never retried; the 08:00 reminder is simply lost until the 08:30 overdue stage. Alerts also go one per dose with fresh crypto per phone, so many doses at one time could hit CPU or subrequest limits. Not reproduced.
**Plan.** Keep the claim (it stops duplicates) but record the outcome, and let the next sweep retry a stage whose delivery failed, up to a few minutes. Send one combined alert when several doses share a time. Spec 005.
**Acceptance.** With Telegram failing once then recovering, the reminder arrives within two sweeps and only once.

### IMP-025 Telegram test goes to every phone — P1
**Problem.** `src/worker/routes/alerts.ts:106-117` calls `deliver` without limiting it, so picking a group pushes "seniorApp is connected" to all subscribed phones. Spec 006 FR-502 says the test goes to the group. Not reproduced.
**Plan.** Send the test to Telegram only.

### IMP-026 CPU cost of History, Trends, Report — P1
**Problem.** Every day x item x version x time calls `localToUtc` (`src/shared/tz.ts:79-103`), which runs `Intl.formatToParts` at least four times; superseded versions are recomputed for every day (`src/shared/schedule.ts:61-76`, callers in `src/worker/lib/history.ts:68-79` and `src/worker/lib/report.ts:63-90`). Measured on the Mac, not on Cloudflare: 10 items x 5 versions x 3 times over 90 days took 260 ms; over 366 days, 1,024 ms. The free plan allows about 10 ms of CPU. No failure has been seen on Cloudflare.
**Plan.** First measure on the test app with a schedule that has many versions (Workers logs show CPU time). If it is a problem: compute each day's UTC offset once and reuse it for every time that day, and skip versions that cannot be in force on the day.
**Acceptance.** Trends at 90 days with 10 items x 5 versions stays inside the plan's limit on the test app.

### IMP-034 Spring-forward gap merges times — P2
**Problem.** Times inside the skipped hour map to the same instant (`src/shared/tz.ts:93-102`); on 2027-03-14 in America/New_York, 02:15, 02:45 and 03:00 all become 07:00Z. Marking one marks all, and only one alert is sent. Confirmed with a probe script. One day a year, DST zones only.
**Plan.** Keep each time distinct on that day (shift a gap time by its minutes past the hour) and key doses by item + date + hhmm rather than the instant.

### IMP-035 to IMP-040
- **IMP-035** `src/worker/lib/alerts.ts:56-59`: the sweep stops looking at a dose 125 minutes after its time, so a snooze taken at +116 minutes or later never sends its "snooze over" alert. Plan: keep a dose in the sweep while it has an unexpired snooze.
- **IMP-036** `src/worker/routes/measurements.ts:173` and `:239` refuse a linked reading whose date is not the dose's date. A 23:30 BP check taken at 00:10 can only be saved as 23:59 or unlinked. Plan: allow a linked reading up to 2 hours after the dose time, across midnight.
- **IMP-037** `src/worker/routes/today.ts:147` looks the dose up again after the commit and throws `dose_unknown` if it is no longer scheduled. Largely removed by IMP-010; check after that lands.
- **IMP-038** `src/worker/routes/members.ts:50-55` and `:64-69`: the "last admin" count and the change are separate calls, so two admins acting at once can leave none. Plan: one conditional `UPDATE … WHERE (SELECT COUNT(*) …) > 1`.
- **IMP-039** The invite token is in the API path (`src/worker/routes/invite.ts:47-84`) and Workers observability logs request URLs. Whether the token is actually captured is not confirmed. Plan: check the logs on the test app first; if it is there, send the token in the request body.
- **IMP-040** A join ticket stays valid for 10 minutes after a PIN change (`src/worker/lib/crypto.ts:66-83`). `Report.tsx:22` and `ItemForm.tsx:134`, `:420` use the phone's clock, so a phone past Dad's midnight makes the default report fail with `day_unknown`.

### IMP-044 BP row and time column wrap — P1
**Problem.** At 390 px a normal reading, "120/80 · pulse 72", wraps to three lines in the mono column next to Remove, and "11:59 PM" wraps in the time column of Today.
**Plan.** Put the pulse on its own second line by design ("120/80" then "pulse 72"); give the time column a fixed width that fits "12:59 PM" on one line. Files: `src/web/screens/Readings.tsx`, `src/web/screens/Today.tsx`, `src/web/screens/Day.tsx`.
**Acceptance.** At 390 px a BP row is two lines and every time is one line.

### IMP-045 to IMP-047
- **IMP-045** After "Add to the schedule" fails validation, focus stays on the button. Plan: move focus to the first field with an error (`src/web/screens/ItemForm.tsx` and the reading sheets).
- **IMP-046** Hide the "from 0 entries" line when the urine total is 0.
- **IMP-047** DESIGN.md Layout says "three text tabs"; the app has Today, History, Schedule, Family. Plan: correct DESIGN.md (or ask the owner if three was the intent).

### IMP-048 `deploy:test` script — P1
**Problem.** `npm run deploy` builds, migrates and deploys Dad's app in one step, but the test app has no equivalent. On 2026-12-07 it was found running an old build without the "Other" item type and without migration 0006.
**Plan.** Add `"deploy:test": "vite build && wrangler d1 migrations apply DB --remote --env test && wrangler deploy --env test"` to `package.json`, commit the `env.test` block in `wrangler.jsonc`, and name the script in CLAUDE.md and rule 4 above.

### IMP-049 What testing did not cover — P1
The 2026-12-07 run did not see these; each needs a check before Dad's app is updated:
- the red overdue band and chip, and the 15-minute repeat (no dose stayed open for 30 minutes during the run);
- dark mode on a real phone (contrast was calculated from the palette, and fork-2 ran axe in dark; nobody looked at it on a device);
- push alerts arriving on an iPhone and an Android phone, including after sign-out (IMP-014);
- Telegram delivery (the bot token is not set on the test app);
- the printed Doctor report (print preview and PDF).

### Second test report (source Q) — where each point went
The owner pasted in a second tester's full pass on 2026-12-07. It found 13 issues and no crashes.
It confirmed: no script injection, double taps make no duplicates, inline errors are clear, the
audit log is good. Another person was editing the same data during that pass, so some items came
and went.

| Point in the report | Where it is tracked |
|---|---|
| Q1 Wrong-PIN message hidden | new IMP-050 |
| Q2 "Dad" hardcoded | new IMP-051 |
| Q3 Band contradicts the list; "Next:" sometimes wrong | green check part: IMP-004 (done); the rest: new IMP-052 |
| Q4 Doctor report overflows sideways | IMP-003 (done), IMP-011 (review) |
| Long text overflows on Today at high zoom | IMP-011; recheck at 200% zoom before closing it |
| Stop-item dialog warns about a dose already given | IMP-043 (review); confirm this exact case there |
| Inconsistent number format; Trends axis labels garbled | new IMP-053 |
| Extreme readings save without confirmation | new IMP-054 |
| Given 20+ minutes early with no confirmation | IMP-012 |
| Bad links land on Today | new IMP-055 |
| Sign out: no confirmation, 24 px link | new IMP-056 |
| Light grey helper text at about 13 px; raise base font to 18 px; darken secondary text | IMP-027 (see the measurement note there below), IMP-028 |
| Status chips differ mostly by colour | new IMP-057 |
| Buttons 56 px or taller; bold overdue badge | new IMP-058 |
| Narrow 480 px column on desktop; larger-text setting | IMP-029, IMP-028 |
| Loading indicator (2–3 s blank first load) | IMP-008 |
| Add item needs real radio circles | new IMP-059 |
| BP labels "Systolic (top) / Diastolic (bottom)" | new IMP-060 |
| Not tested by Q: PIN lockout, Download all data, a single History day, alerts | lockout: IMP-009 (review); export payload and the day page were checked in source B; alerts: IMP-049 |

**Measurement note for IMP-027 (the two test runs disagree).** Q reports helper text at about
13 px in light grey and buttons at 48 px. The source-B audit measured every screen at 390 px and
found no text under 18 px, no control under 44 px, and secondary text (`--muted`) at 6.7:1 on
paper. Q may have been at desktop width, at a browser zoom, or on the stale build. Before changing
anything for IMP-027, measure again on the current test build at phone and desktop widths and
write the numbers here.

### IMP-050 Wrong-PIN message hidden — P1
**Problem.** On the join screen, tap Continue with empty boxes, then type a wrong PIN: the screen keeps showing "The PIN is 6 digits" (`src/web/screens/Join.tsx:103`) and never shows the server's "That PIN isn't right. 4 tries left." (`src/worker/routes/invite.ts:70`). The person cannot tell they are using up tries.
**Plan.** Clear the local length error when the PIN changes or a request starts, and always show the server's message when it answers. IMP-002 rewrote this screen (no auto-submit), so reproduce on the current build first. Spec 001; e2e test: empty Continue, then wrong PIN, expect the tries-left message.
**Acceptance.** After any wrong PIN the tries-left message is on screen, whatever happened before.

### IMP-051 "Dad" hardcoded — P1
**Problem.** Skip reasons offer "Dad refused" and the band's screen-reader label is "How Dad is doing today" (`src/web/screens/Today.tsx:26` and `:327`), even when the person cared for is named otherwise ("test" here).
**Plan.** Build both from the circle's `recipientName` ("test refused", "How test is doing today"). Search `src/` for any other literal "Dad" in user-facing text, including alert wording in `src/shared/alerts.ts` and `src/worker/lib/telegram.ts`.
**Acceptance.** No user-facing string contains "Dad" unless that is the recipient's name; a unit test with another name.

### IMP-052 Band "Next:" and "All done so far" — P1 · recheck
**Problem.** Q saw a green "All done so far today" while a 9:40 PM BP check was still to come, and a "Next:" time that was sometimes wrong. IMP-004 already removed the green check for empty, skipped and not-yet days. Two things are left: (a) "All done so far" with doses still to come is the intended wording (FR-207), and may still read as "finished"; (b) the wrong "Next:" time was not reproduced, and other people were editing the schedule during both test runs, which alone can explain it.
**Plan.** On the current build, with nobody else editing: add items at known times, mark some, and check "Next:" against the list after each change, including after a time edit with "Start now". If it is ever wrong, write the steps here and fix `band()` in `src/shared/today.ts`. Ask the owner whether "All done so far today · next 9:40 PM" on one line would be clearer.

### IMP-053 Number formatting and Trends axis — P2
**Problem.** The urine total shows "4250 mL" while other values use a thousands comma ("999,999.999"); very large custom values garble the Trends axis labels.
**Plan.** One `formatNumber` used for every reading and total; abbreviate axis ticks above 9,999 ("10k", "1M") in `src/web/components/Chart.tsx`.

### IMP-054 Confirm extreme readings — P1 · needs decision
**Problem.** 260/160 with pulse 220 saves at once. A slip of the finger (1200 for 120 is already refused, but 210 for 120 is not) goes into the doctor report.
**Decision needed.** The roadmap lists "Out-of-range reading warnings" under *Not now*, with the rule "Record, don't advise". A confirmation is not advice if it only asks "Save 260/160? That is unusually high — check you typed it right" without saying what to do. Owner chooses: (A) add that typo check for values far outside usual ranges; (B) leave as is.

### IMP-055 "Not found" page — P2
**Problem.** Any unknown address (`/history/trends`, a mistyped link) silently shows Today (`src/web/App.tsx`).
**Plan.** A small "That page does not exist" screen with a "Go to Today" button.

### IMP-056 Sign out — P1
**Problem.** "Sign out on this phone" acts on one tap, and Q measured it as a 24 px link. A caretaker who taps it by accident needs the link and PIN again.
**Plan.** Confirmation sheet ("Sign out on this phone? You will need the invite link and PIN to come back."), and make it a full-height ghost button. Measure the control first: the source-B audit found no control under 44 px on Family. `src/web/screens/Family.tsx`; do together with IMP-014, which changes the same handler.

### IMP-057 to IMP-060 — P2
- **IMP-057** Chips: Given has a check icon and green tint, but Later and Skipped are both outlined grey words. Plan: give each its own icon (clock for Later, a slashed circle for Skipped) so they differ without colour, per DESIGN.md "colour plus an icon plus a word".
- **IMP-058** *Needs decision.* DESIGN.md sets full buttons at 60 px and the in-row variant at 48 px. Q asks for 56 px or more everywhere and a bolder overdue badge. Taller in-row buttons make each dose row longer. Owner chooses; DESIGN.md changes first.
- **IMP-059** Add item: the four type options are boxes with a hidden radio input; unselected ones show no circle. Plan: draw a visible radio circle in each (`src/web/screens/ItemForm.tsx`).
- **IMP-060** BP sheet labels: "Systolic (top)" and "Diastolic (bottom)" (`src/web/screens/Readings.tsx`); the errors already say "top number" and "bottom one".

### IMP-125 Clear leftover test data — P2
**Problem.** The test runs of 2026-12-07 and 2026-12-08 left data in the **test app only** (Dad's app has none of it): schedule items named "ZZ …" (long names, an HTML name, a formula name, "ZZ Race pill"), "QA …" items, extreme readings (260/160, 2000 mL), and the members "QA Tester", "QA Bot 🤖" and "QA Race B". It clutters Today, Trends and the report there, and makes new test results harder to read.
**Plan.** Decide first whether to keep a small fixed set for re-testing (one long-name item and one formula-name item are useful for IMP-011 and the export guard). Then, signed in to the test app as an admin: stop the other ZZ/QA items, remove the test readings, remove the QA members. Removing members and stopping items is the owner's or an admin's action; the items and readings stay in the audit log by design. Alternative: reset the test database and set the test app up again (loses the invite link and PIN).
**Acceptance.** Today on the test app shows only items someone means to keep; Family lists only real testers.

### Releases reported by other sessions (recorded 2026-12-10)
Two releases were reported back to the main session by the forked sessions and were not yet in this file:
- **PR #1, 2026-12-07.** The first batch (everything up to IMP-062) was committed, merged to `main` and deployed to the test app and Dad's app. Nothing was left half-finished in the shared folder at that point. The leftover test data it mentions is IMP-125.
- **PR #6 "Calm blue colour scheme", merged 2026-12-08 (f512467).** The owner chose option B, calm blue: soft blue page (#EEF3F9) with white dose rows, blue #1D4E89 for main buttons, selected choices and the current tab, navy dark mode, print still black on white; green, amber and red unchanged and still status only. DESIGN.md has the decision-log row. Live on Dad's app as version a43bce7e, serving the same files as the test app; no database change. Reported checks: typecheck, lint, 361 unit/API tests, e2e 31 passed with axe clean in light and dark, checked at 390 px on the test app. **Not checked by the reporting session:** the blue scheme on a real phone in daylight and in a dim room (add to IMP-049's list), and the printed report after the change.

### Independent audit, 2026-12-10 (source A) — checked against the code
The owner shared an independent audit (seniorApp independent audit, Dec 10, 2026). It ran 20 of
26 caregiver, family, admin and doctor tasks at phone width from about 11:57 PM to 12:05 AM
Pacific (so it crossed midnight), plus a security review with curl. Each point was checked against
the code that is live on both apps (commit 08d3f07, branch `claim-once`) before it became a task.
"Confirmed" means the code does what the audit says; "not reproduced" means it rests on the
audit's screenshots alone; "by design" means an earlier decision chose it.

**Where each audit point went.**

| Audit point | Verdict after checking | Task |
|---|---|---|
| R1 After midnight the band mixes yesterday's and today's doses | Confirmed: `bandWithout` in `src/shared/today.ts` puts yesterday's still-open doses into the same "N overdue: …" line as today's, and the times do not say which day | IMP-126 (P0) |
| R2 "Done for today · 13 skipped" with 0 given | Confirmed: a skipped-only day is the neutral band "Done for today · N skipped" (IMP-004 design) | IMP-127 (P0) |
| R3 11 misses from yesterday, no escalation | Partly: missed doses stay on Today (FR-259) but alerts stop at 2 hours, and alerts were off in that circle | IMP-135 (P1, decision) |
| R4 Skip reason optional | Confirmed: "Reason (optional)", Skip works empty (`Today.tsx` skip sheet) | IMP-128 (P0) |
| R5 Insulin early prompt same as a pill | Seen by the audit; no per-item risk level exists | IMP-136 (P1) |
| R6 Report counts days before an item existed; unsorted not-marked list; look-alike names | Not reproduced. Look-alike names are partly handled (IMP-089 in "Which item"), not in the report | IMP-129 (P0) |
| R7 11:59 PM reading saved at 12:00 AM next day | Not reproduced. Likely cause: the open sheet follows Today's midnight refresh (IMP-062) and takes the new date | IMP-130 (P1) |
| R8 Trends average includes extremes, no band | Seen by the audit | IMP-141 (P2) |
| R9 Given/Skip not in Recent changes | By design (doses are in All activity, IMP-070); the name misleads | IMP-142 (P2) |
| R10 `/history/2026-02-31` shows March 3 | Partly: the server refuses it (`checkDay`), but the screen heading formats the bad date as March 3 | IMP-143 (P2) |
| H-1 PIN counter resets (High, unverified) | **Not a bypass.** Every try, malformed ones included (`pinBody` allows any string up to 20), is counted before the check on three counters: the phone (5), the network (20 per 15 min) and the whole circle (30 per 15 min) (`src/worker/lib/lockout.ts`). A cookieless client gets a new phone counter each time, which is why the audit always saw "4 tries left", but the network and circle counters still move. What is left is real but smaller | IMP-132 (P1) |
| M-1 New member joins with link + PIN, no approval | By design: D-028 (claim once) gates existing names only | IMP-133 (P1, decision) |
| M-2 Flat member powers | By design for the schedule (D-009 "any member edits"); the invite link (`GET /api/circle/invite`) and export have no admin check | IMP-134 (P1, decision) |
| M-3 Push endpoint accepts any https host | Confirmed: `pushSubBody` only checks `https://` | IMP-131 (P1) |
| L-1, L-3 HSTS and other headers | Confirmed: `public/_headers` has CSP, nosniff and referrer policy only; `connect-src` allows any `wss:` | IMP-137 (P1) |
| L-2 No Origin check | Seen by the audit; JSON-only bodies and SameSite=Lax cookies are the current guard | IMP-138 (P2) |
| L-4, L-5, L-7 Sessions, invite expiry, retention | Seen by the audit | IMP-140 (P2, decision) |
| L-6 Control and bidi characters | Confirmed: `optionalText` and `normaliseName` only collapse whitespace | IMP-139 (P2) |
| Text 11–13 px, row buttons 28–30 px, tab bar covers the last row | Not confirmed: the smallest text token is 18 px, in-row buttons are `min-h-12` (48 px), the tab bar is `sticky` (content can scroll above it). The audit's screenshots were captured at 1280 px wide, which may explain the numbers. Same disagreement as IMP-027's note | IMP-145 (P2) |
| Copy and layout notes | Several conflict with decisions already made (see IMP-144) | IMP-144 (P2) |
| Server allows 2,000 mL without the UI's "over 1,000 mL" check | Confirmed but low value: the server range is the real limit; the check is for typos in the UI | no task |
| Test members still in the circle (QA Tester, QA Bot, QA Race B, and the audit's QA Sec Bot) | Test app only | IMP-125 |

**Ranking (2026-12-10, timer session).** Kept the order below: the P0 band and skip fixes protect the family's reading of "did Dad get his medicine", and are small and in shared code; IMP-129 needs a reproduction first; IMP-137 and IMP-131 are small header and allow-list fixes; the decision items wait for the owner.

**Order of work for the audit tasks.** P0 first: IMP-126 and IMP-127 (both in `src/shared/today.ts`
`band`, do together), then IMP-128, then IMP-129 (reproduce first). Then the quick P1 security
fixes IMP-137 and IMP-131, then IMP-132, IMP-130, IMP-136. Bring IMP-133, IMP-134, IMP-135 and
IMP-127's colour to the owner as one decision list.

### IMP-126 Band after midnight names the day — P0
**Problem.** At 12:00 AM the band read "3 overdue: ZZ Race pill 10:00 PM, QA retime pill 11:06 PM and 1 more" and "Also due now: 11:57 PM…", mixing last night's still-open doses (FR-259, IMP-102) with today's, while today's rows said "Later". A caregiver cannot tell which doses are tonight's.
**Plan.** Spec 003 first (FR-259, FR-261). Keep yesterday's open doses out of the headline's count of today's; give them their own line in the band ("From last night: 2 overdue — …") and keep their rows under "Still open from yesterday". Times from yesterday always carry the day ("10:00 PM last night"). `src/shared/today.ts` `bandWithout`/`band`, `src/web/screens/Today.tsx`; unit tests at 00:00 with open doses from both days.
**Acceptance.** At 00:05 with one open dose from 22:30 and one due today at 00:00, the band names each with its day, and the count of today's overdue doses excludes last night's.

### IMP-127 Skipped-only day must not read as "done" — P0
**Problem.** With 0 given and 13 skipped the band said "Done for today · 13 skipped" (neutral, clock icon). From far away "Done" reads as "Dad got his medicine".
**Plan.** Wording (no decision needed): nothing given → "No doses given today · 13 skipped"; mixed → "8 of 10 given · 2 skipped"; all given → "All given today". **Decision needed for colour:** the audit proposes an amber warning band for a skipped-only day; DESIGN.md reserves amber for "due". Options: (A) keep neutral with a warning icon; (B) amber with a warning icon, and DESIGN.md says amber also means "needs a look". Spec 003 FR-207; DESIGN.md band.
**Acceptance.** No band containing "Done" or "All" when nothing was given; unit tests per wording.

### IMP-128 Ask for a skip reason — P0
**Problem.** "Reason (optional)"; Skip this dose works empty. A doctor cannot tell a held dose from a slip.
**Plan.** Spec 003 first. "Skip this dose" stays disabled until a chip is chosen or text is typed; chips: "<name> refused", "Doctor said to hold it", "Not needed today", "Other" (opens the text field). Existing skips without a reason show "No reason given" in the report. `Today.tsx` and `Day.tsx` skip sheets; e2e test.
**Acceptance.** A skip cannot be saved without a reason; the report shows each skip's reason.

### IMP-129 Report counting and order — P0 · reproduce first
**Problem.** The audit's report counted a "QA midnight pill" as not marked on Mon 7 Dec, before it existed, gave 37 doses at 16% given, listed not-marked doses out of date order, and showed three "ZZ FR-117 check" lines that cannot be told apart.
**Plan.** Reproduce on the test app: add an item today with "Count today" (FR-138) and with a past time, then open a 7-day report. If days before the item's first version count, fix the range in `src/worker/lib/report.ts`. Sort not-marked and late lists by date and time. Show time and dose next to look-alike names (as IMP-089 did for "Which item"). Say "Pacific time" beside the zone name. Spec 010.
**Acceptance.** An item added today adds no "not marked" lines to earlier days; lists are in date order.

### IMP-130 to IMP-137 — P1
- **IMP-130** Reading on the wrong day at midnight. Reproduce: open Log BP at 11:59 PM, save at 12:00. Plan: the sheet keeps the date it was opened on and shows that date beside the time field (`src/web/screens/Readings.tsx` `useTakenAt`). Spec 004 FR-306.
- **IMP-131** Push subscribe allow-list. `pushSubBody` in `src/shared/schemas.ts` accepts any `https://` URL. Plan: allow only known push services (fcm.googleapis.com, updates.push.services.mozilla.com, *.notify.windows.com, web.push.apple.com), port 443, no IP literals or localhost; check again before sending in `src/worker/lib/webpush.ts`. Spec 007.
- **IMP-132** PIN guessing ceiling. Today: phone 5, network 20 and circle 30 wrong tries per 15 minutes, each counted before the check. The circle cap still allows about 2,880 guesses a day, so a patient script could find a 6-digit PIN in months, and nobody is told. Plan: add a daily circle cap (for example 60 wrong tries per 24 hours, then joining waits until the next day), tell admins on a circle lock (Telegram or push), and make the tries-left message the lowest of the counters. Keep in mind a circle lock also stops real family joining; the message must say to ask an admin. Spec 001 FR-010, FR-026.
- **IMP-133** *Needs decision.* New members join with no approval (D-028 left "I'm new" open). Options: (A) leave as is; (B) tell admins on every join, with a one-tap Remove; (C) "I'm new" also waits for an admin's Let in, like a claimed name.
- **IMP-134** *Needs decision.* Member powers. D-009 says any member edits the schedule. Options to consider one by one: invite link admin-only; export admin-only; tell admins when a medicine is stopped or an export downloaded; a read-only "viewer" role for remote family.
- **IMP-135** *Needs decision.* After the 2-hour alerts end, an unmarked dose only waits on Today. Options: (A) one more alert to admins only at +4 hours; (B) a morning summary of yesterday's unmarked doses; (C) leave as is. Relates to IMP-123 (snooze) and IMP-024.
- **IMP-136** High-alert items. Insulin given 20 hours early shows the same generic check as a vitamin, with "Yes, given now" as the main button. Plan: for insulin (and any item an admin marks high-alert), the early prompt names when it was last given and the dose text, and Cancel is the main button. Spec 003 (early-give confirm), 002 (flag).
- **IMP-137** Headers in `public/_headers`: `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `Permissions-Policy` (camera, microphone, geolocation off), `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`; `connect-src 'self'` (same-origin `wss:` is covered by `'self'` in current browsers; check on an older iPhone before dropping `wss:`). The audit's "plain http:// returns a bare 500" is on workers.dev; check whether it still happens.

### IMP-138 to IMP-145 — P2
- **IMP-138** Origin check: refuse non-GET API requests and the `/api/live` upgrade when `Origin` is present and not the app's own.
- **IMP-139** Reject control characters (`\p{Cc}` except none) and U+202A–U+202E, U+2066–U+2069 in every text field, in `normaliseName` and `optionalText` (`src/shared/names.ts`, `src/shared/schedule.ts`).
- **IMP-140** *Needs decision.* (a) Session: fixed 90 days now; idle timeout of 14–30 days and a "signed-in phones" list with revoke? (b) Invite link never expires; expire after 7 days or rotate when a member is removed? (c) Removed readings are kept (soft delete, with Undo); state a period and purge?
- **IMP-141** Trends: show how many readings the average uses and the median (no decision). A shaded target band from the doctor's range needs the owner: the roadmap's "Record, don't advise" rule; the family BP alert limit (D-026) could be reused as the band.
- **IMP-142** Rename "Recent changes" to "Schedule changes" and show the clock time beside "7 min ago".
- **IMP-143** Day screen: when the date in the address is not a real date, say "That date doesn't exist" with a link back to History, instead of formatting it.
- **IMP-144** Audit copy and layout notes. Can do: plural band copy ("5 doses overdue"); "Pacific time" instead of "(America/Los_Angeles)" and one date format; the same dose hint on Add and Edit; move Undo away from Change time; put the "undid it, check before giving" note in an amber box with a warning icon; a larger "Show as table". **Need the owner because they reverse a decision:** "Due 9:40 PM" instead of the Later chip (FR-251 chip design); words beside the kind icons (D-027 chose icon and colour only); character counters only near the limit (FR-255 chose a live count); quick "+ BP / + Urine" under the date (FR-254/FR-264 put "Log a reading" after the doses); Snooze and End alarm only while ringing.
- **IMP-145** Re-measure on the current build at 390 px and at desktop width, at Normal and Larger: smallest text, row button height, and whether the tab bar ever hides the last row's buttons at the end of scrolling. If the audit is right at some setting, fix there; otherwise close with the numbers. Also consider the audit's two concrete asks: make the tab bar scroll with the page at 300% zoom or below 480 px height, and whether "Larger" should be the default text size (owner).

### IMP-146 to IMP-162 (independent analysis `IA` and daily review `D10`, 2026-12-11)

**Audit.** Each point was checked against the code, the specs and the decisions log on branch
`review-dec10` (from `audit-dec10`, which is on Dad's app as 6200fb08). The `IA` report repeats
most of the 2026-12-10 audit and was largely fixed by that batch.

| Finding | What the code says | Task |
|---|---|---|
| IA High 1: retime after Given leaves a second unmarked dose | Fixed on 2026-12-10 (D-029, 002 FR-139; moved-dose.test.ts covers the exact 11:30 → 11:31 PM rename case). The given row keeps the time and name it was given under and says "Now {name}, at 11:31 PM from today. This dose counts for 11:31 PM today." The report was probably made before that deploy | none |
| IA High 2: alerts off for everyone; no test alert or per-person status | Partly. Today's "Nobody will be alerted" card comes first (FR-263); Alerts has a test to own phones (FR-603) and an admin test to everyone (FR-612), and "Who gets alerts" gives counts, not names. No Telegram bot on the app is a set-up step, not code. Not built: names of who has alerts on, and a set-up that cannot finish with nobody alertable | IMP-161 |
| IA Medium: renamed/retimed item not reflected in today's marked dose | By design (FR-117, FR-139): a marked dose keeps what was given; the moved note names the new name and time | none |
| IA Medium / improvement 3, D10-8: no blood sugar without a schedule | Confirmed: only items with a unit appear under Log a reading | IMP-146 (done) |
| IA Medium / improvement 4: early/late Given not confirmed or labelled | Already there: FR-218 asks at 15 min early or 60 min late and the row says how early or late. Closer than that is by design | none |
| IA Medium / improvement 5: Schedule list stale | Fixed 2026-12-10 (FR-142) | none |
| IA Medium / improvement 7: every member edits the schedule and shares invites | By design (D-009); the decision list is IMP-134 | IMP-134 |
| IA Medium: History shows only three day cards | Not reproduced: History pages back with "Show older days". A new test circle has only its days since the chart started | none |
| IA Medium: alerts-off warning buried | Fixed 2026-12-10 (FR-263 placement) | none |
| IA Low: errors stay after a field is fixed; D10 "New or minor" | Confirmed on Add and Edit item: FR-219 was not wired there | IMP-150 (done) |
| IA Low: urine average denominator | Fixed 2026-12-10 (009 FR-803) | none |
| IA Low: unlabelled icons, duplicate accessible names; D10-7 | Icons carry the kind's word for screen readers (D-027). Row buttons name the item ("Given: Insulin 8:00 AM"); only two items with the same name and time read alike (IMP-089 warns about those) | IMP-144 (owner) |
| IA Low: long Today, narrow desktop column; skeleton flashes | Narrow column by design (DESIGN.md Layout). Skeletons show only on a first visit (NFR-211) | IMP-160 for skeleton shapes |
| D10 Blocker: band colours | DESIGN.md: "Green is earned … a day with a skip gets the neutral band" (IMP-004). Changing it reverses a design decision | IMP-158 (owner) |
| D10-1 row buttons 112px | Confirmed: Skip was about 64–73px wide. Four buttons only while a dose rings (D-015) | IMP-152 (done, width) |
| D10-2 tab bar | Same disagreement as IMP-145 (re-measure first) | IMP-145 |
| D10-3 Larger by default | Owner choice | IMP-159 (owner) |
| D10-4 numbers font | IMP-082 kept mono for clock times and PINs only; DESIGN.md Typography | IMP-144 (owner) |
| D10-5 Later chip, D10-7 icon words, D10-8 quick log under the date, D10-10 counters | Each reverses a decision (FR-251, D-027, FR-254/264, FR-255) | IMP-144 (owner) |
| D10-6 report zone, date formats, name column at 300% | Confirmed | IMP-156 |
| D10-9 undone note | Confirmed: plain amber text | IMP-152 (done) |
| D10-11 alerts-off card | Confirmed: Today had a link, Alerts a button | IMP-153 (done) |
| D10-12 Stop dialog | Confirmed: up to three messages, "Stop {name}", the dialog focused its first button | IMP-147 (done) |
| D10-13 Undo next to Change time | Confirmed | IMP-152 (done) |
| D10-14 "Times are test's time." | Confirmed | IMP-151 (done) |
| D10-15 Show as table | Confirmed | IMP-157 |
| D10-16 Sign out and Leave focus | Confirmed for every destructive sheet | IMP-148 (done) |
| D10-17 typed text lost on Back | Confirmed | IMP-149 (done) |
| D10-18 Loading heading and skeleton shapes | The visible "Loading…" word is NFR-210 and FR-215 (owner asked for words). Shapes per screen is fair | IMP-160 |
| D10-19 bad-link page differs | Confirmed; the signed-in one also said links expire, which they do not | IMP-155 (done) |
| D10 new: invite link empty for 2 s | Confirmed | IMP-154 (done) |
| D10 new: `/history/2026-02-31` | Already IMP-143 | IMP-143 |
| D10 new: report duplicate item names | Confirmed | IMP-156 |

| ID | Task | Status | Owner | Source |
|---|---|---|---|---|
| IMP-146 | Blood sugar in Log a reading with nothing scheduled (adds an anytime item on first tap) | done (004 FR-341) | review-dec10 session | IA M, IA 3, D10-8 |
| IMP-147 | Stop sheet: one message, "Stop this item", Cancel focused | done (002 FR-143) | review-dec10 session | D10-12 |
| IMP-148 | Destructive sheets start on Cancel (undo, remove reading, stop, sign out, leave, remove member, let in) | done (003 FR-270) | review-dec10 session | D10-12, D10-16 |
| IMP-149 | Add/Edit item: "Discard changes?" before leaving with typed changes | done (002 FR-144) | review-dec10 session | D10-17 |
| IMP-150 | Add/Edit item: an error goes away when its field is changed | done (003 FR-219) | review-dec10 session | IA L, D10 new |
| IMP-151 | Add/Edit item: "Times are in Dad's time zone (Pacific Time)." | done (002 FR-145) | review-dec10 session | D10-14 |
| IMP-152 | Today rows: undone note in an amber box; Undo away from Change time; buttons 112px wide | done (003 FR-258, FR-271, FR-272) | review-dec10 session | D10-1, D10-9, D10-13 |
| IMP-153 | Alerts-off cards on Today use the filled Turn on alerts button | done (003 FR-263) | review-dec10 session | D10-11 |
| IMP-154 | Invite: "Loading link…" while the link loads | done (001 FR-063) | review-dec10 session | D10 new |
| IMP-155 | One explanation of a bad invite link, signed in or not | done (001 FR-064) | review-dec10 session | D10-19 |
| IMP-156 | Report: zone in words, one date format, names wrap at 300%, repeated item names told apart | done (010 FR-932, FR-933, FR-934; same-name notes checked by unit tests only) | review-dec10 helper | D10-6, D10 new |
| IMP-157 | Trends: Show as table is a 48px button that toggles to Hide table | done (009 FR-842) | review-dec10 helper | D10-15 |
| IMP-158 | Band colours: amber for partly given and skipped-only (with Review skipped), green for all given even with yesterday open, overdue headline and names on two lines, yesterday in its own amber card | needs decision: reverses DESIGN.md "neutral band for a day with a skip" (IMP-004) and IMP-127's parked colour | | D10 blocker |
| IMP-159 | Larger text by default | needs decision | | D10-3 |
| IMP-160 | Loading: per-screen skeleton shapes; whether the "Loading…" word is for screen readers only | shapes done (003 NFR-214) · needs decision (the Loading word) | review-dec11 session
| IMP-161 | Alerts: list who has alerts on by name; set-up cannot finish with nobody alertable unless the admin says so; connect a Telegram bot on Dad's app | names done (007 FR-616) · needs decision (set-up) · owner action (bot) | review-dec11 session
| IMP-162 | Fold D10-2 (tab bar padding, static bar at large text, pill) into IMP-145's re-measure | done with IMP-145 (static bar on short screens; padding and pill not needed: nothing is covered) | review-dec11 session
| IMP-163 | gstack review (2026-12-11): one phone already locked out could still use up the family-wide PIN counters and pause joining for 24 hours without telling anyone; a new invite link or PIN did not lift the pause; parallel tries could send the notice twice | done (001 FR-068) | review-dec11 session
| IMP-164 | gstack review: the page kept for opening offline lost its security headers; the Welcome screen's loading skeleton; the insulin warning box now uses the warning message (icon, amber text); same-name report query no longer binds one value per item | done (001 FR-062, NFR-214, DESIGN.md Warning, 010 FR-934) | review-dec11 session
| IMP-165 | gstack review, needs decision: (a) join requests show only the member's name, so a fake request for an admin looks like a real new phone (cap open requests, warn on admin names?); (b) an iPhone that adds the app to the Home Screen may get a new phone mark and have to ask an admin; (c) the setup code is now a lasting admin sign-in: require a long code and tell admins when it is used?; (d) a phone let in by mistake can only be cut off by removing and re-adding the member; (e) `/api/me` writes on every app open; (f) Activity search ignores case for English letters only | needs decision | review-dec11 session

### What already works (checked 2026-12-07, no task needed)
- **Validation.** About 35 bad inputs through the API were all refused with clear errors: empty and over-long names, duplicate and invalid times, more than six times, out-of-range BP and urine, decimals, future and garbage dates, reversed and over-long report ranges.
- **Two phones at once.** Marking the same dose from two requests gives one winner and "QA Tester already recorded this at 9:33 PM" for the other; double undo is safe.
- **Permissions and privacy.** A non-admin cannot rotate the invite link or change the PIN. The export holds no PINs, hashes, session ids or tokens.
- **Live sync.** A reading saved elsewhere appeared on an open Today screen in about 0.3 s; the band turned amber "Due now" by itself within 30 s of the dose time.
- **Rendering.** HTML in a name shows as text. No text under 18 px and no tap target under 44 px on any screen.
- **Colours.** Every text pairing in both palettes passes WCAG AA by calculation (after IMP-041).
- **Schedule changes.** The "Start now / Start tomorrow" question explains what today will look like before saving.

---

### IMP-068 to IMP-072 (review R1, 2026-12-08)
- **IMP-068 Past-time new item — P1.** Plan: when a new item has a time already past today, the form asks "Also count today's 2:30 AM dose?" with **Yes, count it today** (it shows on Today as overdue, so it can be given or skipped) and **No, start tomorrow** (today's rule, FR-109/FR-130). Server: a `startToday` flag on `POST /api/schedule` that makes the first version effective from the start of Dad's care day. The hint switches to `serverNow()`. Acceptance: at 3:00 AM in Dad's zone, adding a 2:30 AM item asks; Yes puts an overdue 2:30 AM dose on Today; No shows nothing today and says it starts tomorrow. Spec 002 first.
- **IMP-069 Roles wording — P1.** Plan: "Who can do what" says everyone can also change the schedule and share the invite link; admins can also make a new link, change the PIN, remove people and make admins. Restricting schedule changes to admins is a new rule: only if the owner asks (then server-side `requireAdmin` on schedule writes, hide the controls, API tests). Acceptance: the text matches what a member can do through the UI and the API.
- **IMP-070 Schedule changes in All activity — P2.** Plan: add item versions (added, changed with before → after, stopped) to the `activity()` feed with who and when, and a **Schedule changes** choice under Show (008 FR-722). Acceptance: each change shows at once with the right person and time.
- **IMP-071 Dose counts — P2.** Plan: one rule in `src/shared/history.ts` for History and Trends: past days "X of Y given"; today "X given · Y skipped · Z not marked · N still to come". Acceptance: at the same moment, History's today row and Trends' today add up to the same numbers.
- **IMP-072 Polish — P2.** Plan: show "Loading…" while the app starts; "Loading item…" until an edited item arrives; the Today header shows Dad's time and zone ("2:15 PM in Karachi"). Acceptance: no empty first frame on a slow connection; no "Add an item" on an edit page.

### IMP-074 to IMP-091 (review 2026-12-09)
**Audit.** Each point was checked against the code (and the test database, read-only) before it became a task.
- **Kept, as suggested:** Stop warning (→ IMP-074; `StopSheet` used `dropsToday(item.todayTimes, …)` and never looked at records, so a given 11:45 PM dose ahead of now was "still to come"), report overflow (→ IMP-076; the note span used `break-words`, which does not lower a table cell's minimum width, and `body { overflow-wrap:anywhere }` split the headers), amber card (→ IMP-077, using the DESIGN.md due tint and due-text, not new hex values), urine check (→ IMP-079, same pattern as BP FR-334), bad invite (→ IMP-080; App.tsx redirected any signed-in /join to Today), counters (→ IMP-084), outlined chip (→ IMP-086), duplicate names (→ IMP-089).
- **Kept, changed:** tab icons (→ IMP-078: icons accompany words, as DESIGN.md's "words on every control" rule wants); readings below the fold (→ IMP-081: a "Log a reading" row, not collapsing given doses, which would hide who gave what); numbers (→ IMP-082: only readings and tables leave mono; clock times and PINs keep it); Trends axis (→ IMP-083: the test app has a value of −0.0001 next to 999,999.999, so `max(0, niceMin)` alone would cut a real value; a value within 2% of the span below 0 no longer drags the axis down); past-time item (→ IMP-075: IMP-068 already asked, but "No, start tomorrow" was pre-selected, so saving without reading hid the dose: now no default); glucose (→ IMP-088: a "Blood sugar (mg/dL)" choice on the existing Other item with the FR-1112 limits, not a new data type, so History, Trends, report and export already work); dose counts (→ IMP-087: wording only, the numbers already reconcile through `doseCounts`).
- **Not taken:** schedule link names (IMP-085: the link's own text names it; an `aria-label` starting "Edit…" would break label-in-name); four buttons on overdue rows (Snooze and End are the owner's D-015 decision); grey helper text to 16px (all text is already ≥ 18px, NFR-004, measured in IMP-027); Telegram setup (not code: the test app has no bot, IMP-025); History search (→ IMP-091, P2, later).

### IMP-166 to IMP-197 (full test pass and code audit, 2026-12-13, source `T13`)

**How it was tested.** The test app at phone size (join with the PIN as a new member "QA Claude", then
Today, History, Schedule, Family). A fresh local build of this branch seeded with a realistic day
(10 items, two at one time, an as-needed medicine, a 38-character name, readings), every screen at
375 and 390 px, Normal and Largest text, light and dark. About 40 API calls with bad input (bad JSON,
impossible dates, far-future times, two phones at once, negative and huge numbers, HTML and formula
text in names, 60-character and Arabic searches). Three read-only code reviews in parallel (Worker
routes, shared rules, the web app against DESIGN.md), each finding re-run or proven from the code and
checked against this file, the decisions log and the specs.

**What held up.** HTML and formula text in names is shown as text everywhere; impossible dates and
out-of-range numbers are refused with a plain sentence; two phones marking one dose get one record and
"already recorded"; extreme BP asks first; no sideways scrolling; nothing under 18px; no control under
48px; every text colour pair passes 4.5:1 in both themes; time zones over 34 zones and 800 days.

**Built** (spec rows first; gate and e2e in the Work log):

| Task | What was wrong | Status | Spec |
|---|---|---|---|
| IMP-166 P0 | All activity search failed with "Something went wrong" for any search over 50 bytes: 49+ letters, or 25+ Arabic/Urdu letters (D1 refuses a long LIKE pattern) | done | 008 FR-733 |
| IMP-167 P0 | At Largest text on a 390px phone a reading ("2,000 mL", "182/96") was squeezed to one character per line beside Edit and Remove; cramped at Normal too. Edit and Remove now sit under the reading | done | 004 FR-344, DESIGN.md |
| IMP-168 P1 | Common one-word names were cut mid-word to keep the kind tag beside them: "Atorvastati n", "Paracetam ol" (Schedule), "Hydroxy chloroq…" (Today). A word is never cut now; the tag drops under | done | 003 FR-281 |
| IMP-169 P1 | Doctor report: the From and To dates lost their year on a phone ("12/13/202") | done | 010 FR-936 |
| IMP-170 P0 | Evening summary: a dose given or skipped before its time was left out ("Nothing was logged today"); two items with one name were merged; an error while building the text used up the day's summary | done | 006 FR-510 |
| IMP-171 P0 | Give all on the server was weaker than the row: it marked a slot hours early, or yesterday's "Not marked" doses, with no question; a repeat (double tap) said "Omar already marked…" to Omar | done | 003 FR-281 |
| IMP-172 P1 | Times were read with Date.parse: "2026-12-06 10:00" (no zone) was saved five hours off, 30 February became 2 March | done | 003 FR-280 |
| IMP-173 P2 | Blood pressure alert took a bottom limit above the top one ("100/200 or higher") | done | 004 FR-344 |
| IMP-174 P1 | Tapping Given on a second row before the first had answered dropped the first row's "Saving…" and opened its buttons; a second tap then said your own name "already recorded this" | done | 003 FR-278 |
| IMP-175 P1 | As-needed check sheet: "Yes, give another now" turned into "at 3:05 PM" while the sheet was open and saved the time the sheet opened; the title said "given a short time ago" for the daily limit too | done | 013 FR-1310 |
| IMP-176 P2 | Dark mode: the primary button's edge was 2.73:1 on a sheet | done | DESIGN.md |
| IMP-177 P2 | History "Show older days" could overwrite a live refresh | done | — |
| IMP-178 P1 | Remove someone with "Also change the PIN": if the PIN step failed the sheet said the removal failed, and the old PIN silently stayed | done | — |
| IMP-179 P1 | Evening summary called a dose "Not marked" the second it came due (9:00 PM insulin in the 9:00 PM summary); now "Due now:" until it is overdue | done | 006 FR-510 |
| IMP-180 P2 | "199 of 200 doses given (100%)"; an average above the highest value; "given 1 times today"; "Enter 1000 to 5000 mL"; "Active Dec 13" for last year | done | 010 FR-936, 013 FR-1310, 004 FR-343 |
| IMP-181 P1 | A failed Given, Skip or Remove far down Today wrote its reason at the top of the page, out of sight; messages now come into view | done | 003 FR-279 |
| IMP-182 P2 | A day outside the chart offered "Try again" | done | 008 FR-733 |
| IMP-183 | Snooze 10 min and End alarm show on every overdue row even while "Nobody will be alerted" (four buttons a row). Built, then taken back: 005 FR-408 and e2e CK-54 keep Snooze with alerts off ("Snoozed by Omar" also tells the family someone is on it). Hide them when nobody is alertable, or keep? | review (on the test app f9768922; owner 2026-12-23: hide them) | 005 FR-408, FR-415 |
| IMP-184 P2 | The medicine icon read as a chain link; "Log a reading" was smaller than its sibling headings; Alerts called the app "Care chart" (it is seniorApp everywhere else) | done | DESIGN.md |
| IMP-185 P1 | "Disconnect group" stopped the whole family's Telegram alerts with one tap | done | 006 FR-510 |

**Found, not built** (each is confirmed unless it says otherwise):

| Task | Finding | Status |
|---|---|---|
| IMP-186 P1 | Two phones giving an as-needed medicine at the same moment both save, past the gap and the daily limit (013 FR-1306): the check and the insert are separate steps. Needs a conditional insert | review (built 2026-12-13, T13b; see below) |
| IMP-187 P1 | Editing an as-needed entry's time skips the gap and limit check (`PUT /api/measurements/:id`) | review (built 2026-12-13, T13b) |
| IMP-188 P1 | Undo on a past day never asks, even for someone else's days-old record; Today asks (003 FR-258). Needs an 008 spec row, then reuse Today's sheet | review (built 2026-12-13, T13b: 008 FR-734) |
| IMP-189 P2 | As-needed: "N today" and the daily limit look back 24 hours, so the 25-hour autumn day undercounts (arithmetic only); a check on an older day says "yesterday" and "today" | built (2002a33, 2d58a46: 013 FR-1313; tracker row was stale, found by review-dec24) |
| IMP-190 P2 | Export and All activity do not know as-needed medicines: no gap or limit column, doses under `other.csv` as "done" | built (1203494: 008 FR-738, 011 FR-1011; row was stale) |
| IMP-191 P2 | Trends and Report: switching 7/30/90 quickly can end on the wrong range, with no "Updating…"; Print stays enabled on the old range | built with IMP-254 (3adcec8, fd1ab40: newest answer wins; row was stale) |
| IMP-192 P2 | Charts: at 90 days a day's tap area is about 3px wide, and has no keyboard access (the table is the fallback) | built (1203494: 009 FR-846, keys and Previous/Next; row was stale) |
| IMP-193 P2 | Screen readers: a tab change moves no focus and announces nothing; time-field errors are not tied to the field. Names in Arabic or Urdu are not direction-isolated, so a time beside one can reorder (plausible, not seen) | focus and field errors built with IMP-259 (003 FR-288); Arabic and Urdu names isolated 2026-12-25 (001 FR-070, `src/shared/bidi.ts`); not in the Report or in Telegram and push text |
| IMP-194 P2 | Invisible characters pass the name rules: "Ali" plus a zero-width space is a second "Ali"; a blank-looking Hangul filler is a valid name. Extends 001 FR-067 | review (built 2026-12-13, T13b: 001 FR-067) |
| IMP-195 P2 | Design: the As needed list and the Give all sheet use bordered cards (DESIGN.md says rows); the as-needed limit labels use "…" as a blank and misalign at Largest; `text-white` and one hex colour are hard-coded; chart axis text scales with the chart (about 15px on a 320px phone) | built (2026-12-25: Give all rows, stacked limit labels with new words, `on-status` and `on-due` tokens, charts drawn at their own width, 009 FR-849) |
| IMP-196 | Today is long (over 4,000px with 10 doses): (a) "Give all 8:00 AM (2)" sits under the first row's buttons, easy to miss: move it above the slot? (b) five empty "X today · Nothing logged yet" sections: fold the empty ones into one line? (c) two items may share a name ("Metformin" and "metformin"): warn on Add? (d) History rows say "Urine 0 mL · 0 BP" on days with no readings | in part (T13b: (b) empty sections left off Today, (d) History says "No readings"; (a) and (c) still need a decision) |
| IMP-197 P2 | The test app has a member "QA Claude" from this pass (no doses or readings recorded there). An admin can remove it in Family | todo |

### IMP-198 to IMP-222 (owner's UI requests and second test pass, 2026-12-13, source `T13b`)

**Asked by the owner in this session** ("the app is congested … log a reading on the top … cleaner,
leaner"; "add readings of a previous day"; "rows of different colour shades"; then "do a comprehensive
testing … improvements md, and build them"). Spec rows first; D-032, D-033.

| Task | What | Status | Spec |
|---|---|---|---|
| IMP-198 P1 | Today was congested: "Log a reading" sat below every dose, the header took two big lines, and up to five empty "X today · Nothing logged yet" sections filled the bottom. Now: a tight header, a two-column "Log a reading" grid at the top (one tap per reading), empty reading sections left off Today. While a dose is overdue or due now, the doses come first and the grid follows (at Largest text with six reading kinds the grid pushed the overdue Given to 1011px on an 844px screen) | review | 003 FR-282, FR-254, FR-264, FR-266; 004 FR-330; D-032 |
| IMP-199 P1 | A reading could only go on today from Today. Every new BP, urine or Other entry now has a Day field (default today, back 30 days and not before the chart started, future refused); Today and a History day say "Saved on … " when it went to another day | review | 004 FR-343 |
| IMP-200 P1 | Rows did not tell kinds apart while scrolling. Every dose row, reading entry, as-needed row and Schedule row has an 8px left edge in its kind's colour (owner chose this over a shaded row, which would lose the Later tint's meaning) | review | 003 FR-283; D-033; DESIGN.md |
| IMP-201 P1 | A back-dated BP reading over the family's limit sent an urgent alert that read as a crisis now. Only a reading taken in the last 6 hours alerts; the sheet says "It was taken earlier, so no alert is sent." | review | 004 FR-345 |
| IMP-202 P1 | Urine quick amounts saved a past day at the current clock time, with the time field out of sight. Changing the Day now clears the time ("Pick a time."); back to today it is now again | review | 004 FR-343, FR-306 |
| IMP-203 P1 | The Day field also showed when editing an entry (beyond FR-343): a moved entry vanished with no message, a dose-linked one failed on save, an as-needed one skipped its check. Edits keep their day | review | 004 FR-343 |
| IMP-204 P1 | Day page: a sheet's title said "on Dec 10" while its Day field said otherwise, and a reading moved to another day vanished silently. Titles drop the date; "Saved on … It is on that day's page." | review | 004 FR-343 |
| IMP-205 P1 | "Log a reading" offered a medicine that had been as needed earlier today (switched to set times or stopped); tapping it failed with "stopped". Medicines are never in the grid | review | 003 FR-254 |
| IMP-206 P2 | A grid button's narrower padding was overridden by the Button's own, and a long one-word name could break mid-word at Largest. Padding fixed, words never cut | review | DESIGN.md (IMP-168) |
| IMP-207 P2 | One error flag marked both Day and Time, so focus went to the wrong field; in the urine sheet a Day error focused Time. Each field has its own; the Day field takes focus itself | review | 003 FR-250 |
| IMP-208 P2 | Clearing the date (iOS Reset) showed "Invalid Date" in the hint and the Time label. Now "Pick Dad's day." | review | 004 FR-343 |
| IMP-209 P2 | An as-needed medicine on a History day could never be back-filled when the server's gap or limit check asked first (no way to confirm), and its button said "Mark done". The sheet now shows the check with "Save anyway", and says "Mark given" | review | 013 FR-1306 |
| IMP-210 P2 | After a late-linked reading saved on the day before, Today did not say where it went. The saved day now comes from the saved time | review | 004 FR-343 |
| IMP-211 P2 | Family in another time zone could not tell whose day the Day field meant. The hint says "(Dad's day)" | review | 004 FR-343 |
| IMP-212 P2 | BP and Other edges were both blue-grey (1.98:1 apart; dark BP was exactly the muted text colour). BP is a deep slate now (#2B3646 / dark #E2E8F0); the date field uses the body font, not mono | review | DESIGN.md |
| IMP-213 P2 | History rows said "Urine 0 mL · 0 BP" on days with nothing logged (IMP-196d). Now only what was logged, or "No readings" | review | 008 FR-702 |
| IMP-214 P2 | Past-day Other entry: if the item's unit changed since that day, the field is labelled with today's unit but the server saves the old version's unit (rare; found by reading the code) | built (2d58a46: 012 FR-1114; row was stale) | 012 FR-1107 |
| IMP-216 P1 | Owner's request: "a + by Log a reading … similar to Schedule adding an item, where one can add anything optional". "+ Add new" beside the heading opens "Add a reading": picks (Blood sugar, Temperature, Oxygen, Pulse, Weight, Pain; ones already there are hidden) or a typed name, optional unit and limits, no times. Saving returns to Today with its entry open. It is a Schedule item from then on | review | 004 FR-346 |
| IMP-215 P2 | The CK-277 swipe test measured the tab bar while Today was still loading (got nothing back) and failed once; it now waits for the doses first | review | — |


**Live QA of the test app (gstack /browse, phone size, light and dark, Normal and Largest), 2026-12-13 11:13–11:42 PM.** Items 5, 6 and the BP "Saved on" were on the build before 1a618e69 and are already fixed there (IMP-203, IMP-204).

| Task | What | Status | Spec |
|---|---|---|---|
| IMP-217 P1 | QA 1, 3: an overdue Given fell below the first screen (y=933 on 844, 1386 at Largest), because the amber "marked … undid" note was squeezed into the name column, about 10 lines at Largest. The note now uses the full row width like the buttons, and says "X marked this given at …, then undid it at …" when one person did both | review | 003 FR-258, FR-264 |
| IMP-218 P1 | QA 2: offline, "Yes, given now" in the confirm sheet did nothing visible; the error was behind the sheet. The sheet now closes and the error shows (Today and History days) | review | 003 FR-206 |
| IMP-219 P1 | QA 4: grid names cut mid-word ("Peakflowmeasu / rement"). A name with a word over 12 letters, or over 22 letters, takes the whole row | review | 003 FR-254 |
| IMP-220 P1 | QA 7: no feedback after logging a reading for today (the entry lands far below). Now "Saved. It is in the readings further down." | review | 004 FR-343 |
| IMP-221 P1 | QA 8: "open again", "Alarm off" and "Saved on …" used the green "given" tint and check. Only given messages are green now; the rest are the neutral message | review | DESIGN.md |
| IMP-222 P1 | QA 9: a double tap on Given, or a second phone of the same person, said "Not saved: <you> already recorded this … Check with them". It now says "already marked by you. Nothing more was saved."; the confirm sheet says "You marked it given … and undid it" | review | 003 FR-206, FR-258 |
| IMP-223 P1 | QA 10: at Largest, "Diastolic (bottom)" wraps and its box sat 32px below Systolic's. They line up by their bottoms | review | 004 FR-331 |
| IMP-224 P2 | QA 19: "No connection — try again." stayed after the connection came back. It goes when the phone is online again | review | 003 FR-206 |
| IMP-225 P2 | QA 11: the phone's Back with a sheet open leaves the page and drops what was typed. Back should close the sheet | built with IMP-258 (3fe6756: 003 FR-287; row was stale) | NFR |
| IMP-226 P2 | QA 12: the first tap on Blood sugar silently adds a Schedule item in your name (by design, 004 FR-341); with "+ Add new" (FR-346) there is now an explicit way, so consider dropping the silent add | needs decision | 004 FR-341, FR-346 |
| IMP-227 P2 | QA 13, 14: reading sheets differ: titles ("Add a reading" for BP), verbs ("Save reading", "Add amount", "Save", "Mark done"), Day/Time order; the urine hint says "do that first" but Time is below the amounts. One pattern: title names the reading, Day and Time together on top, value, Note, "Save reading" | built (2d58a46: 004 FR-349; row was stale) | 004 |
| IMP-228 P2 | QA 15: "Amount in mL: 1 to 2000." for 150.5 (should say whole numbers); 99999999 mg/dL says "Enter a number" (should give the range) | built (2d58a46: 004 FR-350; row was stale) | 004 FR-302, 012 FR-1112 |
| IMP-229 P2 | QA 16, 17: History day rows differ from Today (stacked narrow buttons, "Mark given", no kind tags, "Not marked" where Today says "Overdue"); History list chip is filled red, Today's is outlined; ragged readings line | built (50be210, e0f3255: the day page uses Today's rows; row was stale) | 008, DESIGN.md |
| IMP-230 P2 | QA 18: a future day's page says "That day is not in the care chart." (use "That day has not happened yet."); days before the chart started keep "Previous day" enabled and do not say when it started | built (1203494, 2d58a46: 008 FR-739; row was stale) | 008 FR-706 |
| IMP-231 P2 | QA 20, 21: Stop confirm button should name the item; the "will not be on today's list" note uses the error tint; as-needed Add form still says "It repeats every day", "Morning pills", "Everyone still gets reminders" | built (2d58a46: 002 FR-143, FR-152; row was stale) | 002, 013 |
| IMP-232 P2 | QA 22: an as-needed medicine shows twice on Today (card and a separate list); its "check before giving" sheet cannot pick an earlier time | built (2d58a46: 013 FR-1311, FR-1312; row was stale) | 013 |
| IMP-233 P2 | QA 23: mono on numbers where DESIGN.md wants body-font tabular figures (urine quick amounts, Report numbers, Trends axis, counters) | in part (1203494: date fields and file names in the body font; rechecked 2026-12-25: none use mono; the invite link field no longer does) | DESIGN.md |
| IMP-234 P2 | QA 24, 25, 26: jargon ("bot token", "R or Python", file list before the button), Report has no heading, Help and Invite have no way back but the tabs, Help lacks Log a reading, Day field, as-needed and Not marked | built (1203494: 010 FR-937, 011 FR-1012, 001 FR-052; FR-1012 has no test, IMP-335) | 001, 009, 010 |
| IMP-235 P2 | QA 27, 28: History at Largest clips "Go to a day" and pushes the first day below the fold; at Largest the 170px time column leaves ~150px for names (stack time above name at Larger/Largest) | built (1203494: 008 FR-740; row was stale) | DESIGN.md |
| IMP-236 P2 | QA 29, 30: today's and yesterday's rows of the same item have the same screen-reader names; the as-needed entry reads "Edit Given at …"; the Trends range is not kept on reload or Back (IMP-191 too) | built (2d58a46, 1203494: 003 FR-296, 009 FR-847; row was stale) | 003, 011 |

**Built from the T13 list in this pass:** IMP-186 (a conditional insert: the dose is written only if the
number of doses near that time is what the check counted, otherwise it asks again), IMP-187 (moving an
as-needed dose's time is checked like a new one; "Save anyway" confirms), IMP-188 (008 FR-734: Undo on a
History day always asks first, naming who and when), IMP-194 (invisible and blank-looking characters
dropped from names), IMP-195 in part (As needed is rows with the medicine edge).


### IMP-237 to IMP-294 (independent review `R23` and the nightly reviews `N`, 2026-12-23)

**How it was reviewed.** Three read-only code reviews in parallel (Worker and database, shared
rules and tests, the web app), each finding traced in the code and checked against this file. The
gate on this tree: typecheck, lint, 544 unit/API tests, all green. The test app at 390 px with
gstack's browser: joined with the PIN as a new member "Review Dec23", then Today, History, a day
page, Trends, Doctor report, All activity, Schedule, Add item, Family, Alerts, Help; gave an
as-needed dose, removed it (it stays in the day's log). Then the test app at 195 px and 320 px
wide for the zoom reports. The nightly reviews of Dec 13 to Dec 22 (pasted in by the owner; ids
like N19 are Critiquito's) were each checked against the code before becoming a task.

**How to use these rows.** Each task below has a **Plan** (how), **Tests** (named after the
requirement, written first) and **Check** (what to look at on the test app). Tick the boxes as
they are done; the Status column in the table is still the live record (rule 4). Spec rows go in
before code (rule 3); "new FR" means the requirement does not exist yet.

**What held up.** Every data route has a session check and is scoped to the circle; admin routes
check admin. Origin check and JSON-only writes. PINs, hashes, session ids and the invite token are
in no log line or response. One dose can only be recorded once (unique index), Give all and undo
are single guarded writes. The sweep never sends a stage twice. No API data is ever kept by the
service worker. Today's refresh races are guarded and tested. Sheets trap focus and close on
Escape; destructive ones start on Cancel. No `Date.now()` in the Worker outside `clock.ts`.

| ID | Task | Pri | Status | Source |
|---|---|---|---|---|
| IMP-237 | A reminder whose sweep dies after claiming it is never sent or retried | P0 | review (on the test app f9768922) | R23 server 1 (confirmed in code) |
| IMP-238 | No timeout on Telegram or push calls; phones wait behind Telegram | P0 | review (on the test app f9768922) | R23 server 2 |
| IMP-239 | Nothing tells anyone when the reminder sweep has stopped | P0 | review (on the test app f9768922; the owner still points an uptime monitor at /api/health) | R23 server 3 |
| IMP-240 | "Due now" pushes go out at normal urgency; real-phone delivery (IMP-049, IMP-161) still unchecked | P0 (the check) · P1 (urgency) | urgency: review (on the test app f9768922) · owner action: a locked iPhone and Android | R23 server 4 |
| IMP-241 | The sweep scans whole tables every minute and nothing prunes them | P1 | review (on the test app f9768922) | R23 server 5 |
| IMP-242 | Sweep cost on the free plan is unmeasured; one VAPID signature per phone | P1 | review (on the test app f9768922; CPU per sweep on Cloudflare not measured) | R23 server 6 |
| IMP-243 | Backups are Cloudflare's 7-day Time Travel only; no restore steps written down | P1 | review (on the test app f9768922; steps and `npm run backup` written, restore drilled on a local copy; first real backup is the owner's) | R23 server 7 |
| IMP-244 | A phone whose pushes always fail still counts as "gets alerts" | P1 | review (on the test app f9768922) | R23 server 8 |
| IMP-245 | Over-limit BP alert is never retried, and editing a reading over the limit alerts nobody | P2 | review (on the test app f9768922) | R23 server 9 |
| IMP-246 | A retry after a combined alert sends one message per dose | P2 | review (on the test app f9768922) | R23 server 10 |
| IMP-247 | Saving a reading twice on a weak signal doubles it (doses are protected, readings are not) | P2 | review (on the test app f9768922) | R23 server 11 |
| IMP-248 | An alert can go out seconds after the dose was marked | P2 | review (on the test app f9768922) | R23 server 12 |
| IMP-249 | Telegram error text is stored and shown without hiding the bot token | P2 | review (on the test app f9768922) | R23 server 13 |
| IMP-250 | Member and item caps are check-then-insert and can be raced | P2 | review (on the test app f9768922) | R23 server 14 |
| IMP-251 | Download all data loads every row ever recorded in one go | P2 | review (on the test app f9768922) | R23 server 15 |
| IMP-252 | "Pick the time it was given" on last night's dose saves a time on the wrong day | P0 | review (on the test app f9768922) | R23 web 1 (confirmed in code) |
| IMP-253 | A stalled request never times out while the row already shows a green Given chip | P1 | review (on the test app f9768922) | R23 web 2 |
| IMP-254 | A History day (and History) can show the state from before your tap | P1 | review (on the test app f9768922; History, Trends, report and Day) | R23 web 3; also fixes IMP-191 |
| IMP-255 | A phone can say alerts are on while the server has no subscription for it | P1 | review (on the test app f9768922) | R23 web 4 |
| IMP-256 | No error screen: a render error leaves a blank page; an OK answer with no JSON is used as data | P1 | review (on the test app f9768922) | R23 web 5 |
| IMP-257 | An app left open keeps running old code after a deploy | P1 | review (on the test app f9768922) | R23 web 6 |
| IMP-258 | Sheets lose what was typed: phone Back leaves the page (IMP-225, raised to P1); a failed save closes the sheet | P1 | review (on the test app f9768922) | R23 web 7, N |
| IMP-259 | Screen readers: a tab change moves no focus (IMP-193, raised to P1); time-sheet error not tied to its field | P1 | review (on the test app f9768922) | R23 web 8 |
| IMP-260 | Service worker drops the lazy screens' files on each launch; a tapped alert does not open its screen when the app is already open; manifest icons | P2 | review (on the test app f9768922) | R23 web 9, 10, 11 |
| IMP-261 | "Active 3 hours ago", "7 min ago" and "Go to a day" use the phone's clock | P2 | review (on the test app f9768922) | R23 web 12 |
| IMP-262 | Today.tsx is 1,653 lines and Day.tsx re-implements it: shared dose row, sheets and actions; untested rules move to `src/shared` | P2 | review (on the test app f9768922) | R23 web 13; resolves IMP-229 |
| IMP-263 | A new live socket on every tab change; polling while hidden; Join in the main bundle | P2 | review (on the test app f9768922) | R23 web 14 |
| IMP-264 | DESIGN.md says "rows, not cards, no shadows" and also "each entry is a card with a light shadow" | P2 | review (on the test app f9768922) | R23 web 15 |
| IMP-265 | **Zoom: words stack one letter per line** (medicine names, the Overdue chip, tab words, report buttons) at 200% and up on a phone | P1 (reviewers: blocker) | review (on the test app f9768922) | N19, N1 (reproduced at 195 px) |
| IMP-266 | Early-Given sheet for medicines puts "Yes, given now" first; insulin has Cancel first | P1 | review (on the test app f9768922) | N15 (confirmed, `Today.tsx:1328`) |
| IMP-267 | Today has no at-a-glance status, and yesterday's not-marked doses are nowhere on Today | P1 | done (owner 2026-12-24: nothing of yesterday's on Today; its History day has it; D-047) | N17 |
| IMP-268 | "A new phone wants to sign in as X" shows only the name | P1 | review (on the test app f9768922; phone type and time, no place) | N18; closes IMP-165(a) in part |
| IMP-269 | Trends: readings on one day draw on one line at the right edge; two date labels; "Mon 7 Dec" here, "Mon, Dec 7" in the report | P2 | review (on the test app f9768922; date format and chart marks; the normal band stays with IMP-141) | N13, W6 |
| IMP-270 | Stop sheet: no way to clear today's passed, unmarked doses | P2 | won't do (owner 2026-12-24: stopping never changes the past; doses already due stay on the record; D-046, tests added) | N |
| IMP-271 | Alerts says "ask an admin to connect the Telegram group" when no bot is set up; "bot token" wording | P2 | review (on the test app f9768922) | N20 (confirmed, `Alerts.tsx:330`) |
| IMP-272 | As needed sits below the alerts card and the help card | P2 | review (on the test app f9768922) | N16 |
| IMP-273 | Add item: "…or remove the empty one" with one time row; the name stops at 40 letters with no word | P2 | review (on the test app f9768922) | N14 (confirmed, `ItemForm.tsx:199`) |
| IMP-274 | Small: `/history/trends` and `/history/report` say Page not found; BP form shows one error at a time; a bottom-row button can sit under the tab bar; "Saved." does not name the value; wordy undone note; Schedule changes has no link to All activity | P2 | review (on the test app f9768922) | N, B23 |
| IMP-275 | First open of the day sat on "Loading…" for 8 to 10 s (two nights) | P1 | todo (measured from a computer 2026-12-24: page 0.1 s, health 0.1 to 0.4 s, not reproduced; needs a phone's first open of the day) | N speed |
| IMP-276 | History day page: seven empty reading sections, each with a full-width button (Today got a grid in IMP-198) | P2 | review (on the test app f9768922) | B23; with IMP-229 |
| IMP-277 | Snooze 10 min and End alarm still show 10 hours after the last alert went out | P2 | review (on the test app f9768922) | B23 |
| IMP-278 | All activity "Which item" lists every item ever stopped (about 80 on the test app) | P2 | review (on the test app f9768922) | B23 |
| IMP-279 | Dad's app runs code that is not on `main` and not pushed; no CI runs the gate | P1 | review (CI workflow and deploy guard on `build-dec23`; GitHub shows no runs yet) · owner: pushes and merges | R23 process |
| IMP-280 | Tracker upkeep: 26 rows still say `review`; "Now working on" and "Done and left" are from Dec 7 and 8; mission.md says DRAFT | P2 | in progress (IMP-237 to 297 brought up to date; the older `review` rows and mission.md's DRAFT line still need a pass) | R23 process |
| IMP-281 | 014 assistant connector (uncommitted spike): no on/off switch, no Disconnect, no rate limit; anyone can register clients | P1 before it goes anywhere but the test app | review (on the test app f9768922, branch `test-app-dec23`; the real Claude app not connected yet) | R23 server 16, 17 |
| IMP-282 | 014 smaller gaps: no CSP on the consent page, no API tests for `/oauth` and `/mcp`, `/mcp` answers 200 HTML on Dad's app | P2 | review (on the test app f9768922, branch `test-app-dec23`) | R23 server 18 |
| IMP-283 | Test app: member "Review Dec23" left from this pass (no live doses or readings); QA Bot, QA Claude, QA Bot Dec13 and the "QA Bot item …" items are still there (IMP-197) | P2 | needs decision (list below in the work log; removing members and items is the owner's) | B23 |
| IMP-284 | A change saved as "Start tomorrow" starts today as soon as anyone saves another edit to that item | P1 | review (on the test app f9768922) | R23 shared 2 (route traced, doses probed) |
| IMP-285 | Moving the time of a passed, unmarked dose leaves two open doses for one intended dose | P1 | review (on the test app f9768922) | R23 shared 3 (probed) |
| IMP-286 | A dose-text change that starts now does not show on a dose that is already due and open | P1 | review (built 2026-12-24, option A; 002 FR-109, D-045) | R23 shared 4 (probed) |
| IMP-287 | Insulin added as a Medicine under a brand name ("Lantus") gets no high-alert check and is in Give all | P1 | review (on the test app f9768922) | R23 shared 5 |
| IMP-288 | As-needed check says "next from 3:00 PM" when the daily limit is already reached | P2 | review (on the test app f9768922) | R23 shared 6 (probed) |
| IMP-289 | A last alert that is a "snooze over" does not say it is the last; the combined last alert still says "They stay on Today" | P2 | review (on the test app f9768922) | R23 shared 7 (probed) |
| IMP-290 | Trends: urine "average a day" and median count today's part-day total | P2 | review (on the test app f9768922) | R23 shared 8 (probed) |
| IMP-291 | A 12:10 AM dose given at 11:55 PM cannot be recorded with its real time | P2 | review (on the test app f9768922) | R23 shared 9 |
| IMP-292 | "Start now" edit wrongly refused for a dose inside the spring-forward hour | P2 | review (on the test app f9768922) | R23 shared 10 |
| IMP-293 | The Dec 14 Today changes live only in the web app: the server, `band()`, two tests and 003's validation still follow the old rule; the band is hidden by comparing its wording | P1 | review (built 2026-12-24: the server no longer sends them, `band().shown` in shared, tests and 003 validation follow) | R23 shared 12 |
| IMP-294 | Tests: requirement ids with no test, behaviours with no test, e2e skips near midnight | P1 | review (on the test app f9768922; 003, 005 and 013 covered, settable e2e clock, 25-hour day; folding date-named test files not done) | R23 shared 15, 16 |
| IMP-295 | Emergency info one tap from Today (015, D-041): was on Dad's app on 2026-12-10 as bc08f831, then lost when a deploy from a branch without it replaced it. Moved onto `build-dec23` | P1 | review (on the test app f9768922) | owner 2026-12-10, 2026-12-23 |
| IMP-296 | A rename, new dose text or added time after a marked dose was moved brought the moved-to time back as a second open dose, with alerts | P0 | review (on the test app f9768922) | PR #24 review |
| IMP-297 | An unmarked overdue dose moved twice in a day (8:00 to 10:00 to 11:00), then 10:00 added again as an extra dose: the 10:00 dose is not on Today, so a real dose is hidden. `withMoves` in `src/shared/schedule.ts` hides every earlier time in the chain, even one a later edit schedules again | P1 | review (on the test app f9768922) | found while fixing IMP-296 |

**Order of work.** 1. IMP-252 and IMP-237 (small, each can record or lose the wrong thing today).
2. IMP-238, IMP-239, then the real-phone check in IMP-240: together they answer "will the reminder
arrive". 3. IMP-265 and IMP-266 (ten nights open, both small). 4. IMP-279 so the code on Dad's app
is safe on GitHub and the gate runs by itself. 5. IMP-241, 243, 253 to 259. 6. Bring IMP-267,
IMP-270 and the list under "Needs the owner" to the owner as one decision list. 7. IMP-284, IMP-285 and IMP-287 (schedule rules that can show the wrong dose), then IMP-293 and IMP-294. 8. P2.

#### Reminders must arrive (IMP-237 to IMP-251)

**IMP-237 A claimed reminder is lost if the sweep dies — P0.** The sweep writes the `alert_sent`
row first (`src/worker/lib/alerts.ts:163`), sends, then writes the outcome (`:209`). The retry
(005 FR-409) only looks at rows with `pending` set (`:126`). If the run dies in between (a D1
error, the CPU limit, a hung fetch), the row has no `pending`, so nothing is sent and nothing
retries; the family hears nothing until the 30-minute overdue alert.
- [ ] Spec: 005 FR-409 amended ("a stage claimed but with no outcome after 90 s is owed in full").
- [ ] Plan: write `pending='["all"]'` in the claim insert; `recordOutcome` replaces it with the failed channels or clears it. `owed` already picks it up. `src/worker/lib/alerts.ts` only; no migration (`pending` exists since 0008).
- [ ] Tests (`tests/api/alerts.test.ts`): `FR-409: a sweep that died after claiming is retried by the next sweep` (make the outcome write throw at 08:00; sweep at 08:02; exactly one Telegram message and one push); `FR-409: a claim younger than 90 s is not retried` (two sweeps overlapping send once).
- [ ] Check: gate; on the test app nothing to see, so read the sweep log line after a deploy.

**IMP-238 Timeouts on outbound calls — P0.** No `AbortSignal` in `src/worker` (`lib/outbound.ts:7`, `telegram.ts:14`, `webpush.ts:141`); Telegram is awaited (3 tries) before any phone is pushed (`alerts.ts:390` then `:416`).
- [ ] Spec: 005 new FR ("each outbound call gives up after 5 s; Telegram and phones are sent at the same time").
- [ ] Plan: `signal: AbortSignal.timeout(5000)` in `outbound`; `Promise.all` for Telegram and push in `deliver`; honour Telegram's 429 `retry_after` by leaving the channel in `pending` for the next sweep instead of retrying in a row.
- [ ] Tests: `FR-4xx: a hung Telegram does not delay phones` (Telegram never answers; pushes are issued; `pending` is `["telegram"]`); `FR-4xx: an outbound call is aborted after 5 s` (unit, fake timers).

**IMP-239 Know when reminders stop — P0.** A failed sweep only logs (`src/worker/index.ts:133`); `/api/health` says ok without looking at the database or the sweep.
- [ ] Spec: 005 new NFR ("the app says so when no sweep has finished for 5 minutes").
- [ ] Plan: migration 0016 adds `circle.last_sweep_at`; the sweep writes it at the end of each run. `/api/health` returns the age and answers 503 past 5 minutes. `/api/today` carries `sweepAgeMin`; Today shows the amber card "Reminders may not be working. Check the doses yourself." (DESIGN.md Warning) only then. Owner action: point a free uptime monitor at `/api/health` on Dad's app.
- [ ] Tests: `NFR-4xx: health reports a stale sweep` (clock 6 min after the last sweep: 503); `NFR-4xx: Today carries the sweep age`; e2e: with a faked age the card shows, and not otherwise.
- [ ] Check: test app `/api/health` shows an age under 2 min.

**IMP-240 Urgency, and the real-phone check — P0/P1.** `webpush.ts:148` sends the due-time reminder with `Urgency: normal`; push services may hold that for a sleeping phone. IMP-049 (push on a real iPhone and Android phone, Telegram delivery) and IMP-161 (a Telegram bot on Dad's app) have been open since Dec 7: the product's first promise has never been seen working end to end.
- [ ] Plan: every dose alert goes with `Urgency: high`. Test: `FR-602: a reminder push carries Urgency high`.
- [ ] Owner action (P0): on Dad's app, connect the Telegram bot; with one iPhone (Home Screen app) and one Android phone, add a test item due in 5 minutes and write in the Work log when each alert arrived (due, +30, +45), with the phone locked for 20 minutes first. Also confirm Apple accepts the VAPID subject (`alerts.ts:29` falls back to an `example.invalid` address).

**IMP-241 Indexes and pruning — P1.** Every minute: `alert_sent WHERE scheduled_at >= ?` (its key starts with `item_id`), `dose_snooze WHERE circle_id = ? AND scheduled_at >= ?`, `alert_mute WHERE scheduled_at = ?`; `/api/today` looks up `dose_record` by `entry_id` and `measurement_id` with no index. Nothing deletes old alert rows. Rows read grow with age times 1,440 sweeps a day, against the free plan's daily cap.
- [ ] Plan: migration 0016: indexes on `alert_sent(scheduled_at)`, `dose_snooze(circle_id, scheduled_at)`, `alert_mute(scheduled_at)`, `dose_record(entry_id)`, `dose_record(measurement_id)` (the last two partial, non-null). Once a day in the cron, delete `alert_sent`, `dose_snooze` and `alert_mute` rows older than 7 days (they are delivery bookkeeping, not care events).
- [ ] Tests: `NFR: the sweep's queries use an index` (`EXPLAIN QUERY PLAN` shows SEARCH for each statement); `alert rows older than 7 days are pruned; dose records are not`.

**IMP-242 Sweep cost — P1.** Per phone: key generation, a derive, a signature and a fetch, against 10 ms CPU and 50 outbound calls per run. `last_ok_at` is written per phone per alert and read nowhere.
- [ ] Plan: measure first: read `cpuTime` of the scheduled runs in Workers logs on the test app with 10 phones and two alert groups. Then one VAPID header per push origin per sweep; batch the outcome writes.
- [ ] Tests: `NFR: one VAPID signature per push origin per sweep` (spy on `crypto.subtle.sign`); `a sweep with 20 phones makes at most 45 outbound calls`.

**IMP-243 Backups — P1.** Time Travel keeps 7 days on the free plan. `npm run deploy` applies migrations to Dad's database in the same command as the deploy.
- [ ] Plan: `scripts/backup.sh` (`wrangler d1 export dads-care-chart --remote` to a dated file outside the repo); the owner runs it weekly and before every production migration. `sdd/product/tech-stack.md` gets "Restore": the Time Travel command and restoring an export into a scratch database. `deploy` prints the Time Travel bookmark before migrating.
- [ ] Check (drill, once): restore last week's export into a scratch D1 and run the API suite against it.

**IMP-244 Failing phones count as covered — P1.** Only 404/410 drop a subscription; a phone answering 400/401/403 forever is still listed under "Who gets alerts".
- [ ] Plan: `push_subscription.fail_count`, `last_error_at` (migration 0016), reset on success; Alerts shows "Last delivered …" per phone and "not receiving" after 5 straight failures; the coverage count leaves it out. Spec 007 FR-616 amended.
- [ ] Tests: `FR-616: a phone that failed 5 alerts in a row is shown as not receiving`; `a success resets the count`.

**IMP-245 to IMP-251 — P2.**
- [ ] **IMP-245** Route the BP limit alert through one helper that records it under a key like `bp:<id>` so the sweep retries it, and call it from `PUT /api/measurements/:id` too. Tests: `FR-340: editing a recent reading to over the limit alerts once`; `FR-340: the BP alert is retried after a Telegram failure`.
- [ ] **IMP-246** Group owed rows by `(scheduled_at, key)` and retry through `deliverGroup`. Test: `FR-412/FR-409: a failed combined alert is retried as one message`.
- [ ] **IMP-247** Optional `requestId` on `POST /api/measurements` and custom entries, unique on `(recorded_by, request_id)`; the web app sends one per open sheet. Test: `FR-301: the same requestId twice saves one entry and returns it both times`.
- [ ] **IMP-248** Re-read `dose_record` for the claimed doses in the same batch as the claim. Test: `FR-404: a dose marked between the sweep's read and its send is not alerted`.
- [ ] **IMP-249** Replace the bot token with `***` before storing or returning Telegram's last error. Test: `NFR-003: an error naming the URL never stores the bot token`.
- [ ] **IMP-250** `INSERT … SELECT … WHERE (SELECT COUNT(*) …) < ?` for members and items. Test: `FR-024: two joins at 19 members leave 20`.
- [ ] **IMP-251** Export by year, or streamed. Test: bench like IMP-026 with 3 years of data.

#### The web app (IMP-252 to IMP-264)

**IMP-252 Picking a time on last night's dose — P0.** A 10:00 PM dose still ringing at 12:30 AM stays on Today. Given, then "Pick the time it was given": the sheet says "Dad's time, today" (`Today.tsx:848`, no `dayText`), and turns 12:30 AM into an instant on **yesterday's** date (`:1630`), 21 hours before the dose. The server accepts anything from the start of that day (`src/worker/routes/today.ts:117`). "Change time" on such a dose does the same. An after-midnight time cannot be entered correctly at all.
- [ ] Spec: 003 new FR ("a time earlier than the dose's own time means the day after, when that is not in the future"); the sheet names the day.
- [ ] Plan: `givenInstant(doseAt, date, hhmm, zone, now)` in `src/shared/today.ts`, the rule `useTakenAt` already has for readings (`Readings.tsx:93`); used by Today and Day's time sheets; `dayText` "last night" / "after midnight". Server: refuse a `givenAt` more than 12 hours before the dose time.
- [ ] Tests: unit `FR-2xx: 12:30 AM picked for last night's 10:00 PM dose is the next day`; `…a time that would be in the future stays on the dose's day and is refused`; API `FR-2xx: givenAt 20 hours before the dose is refused`; e2e with the clock just after midnight: the row reads "12:30 AM".

**IMP-253 Timeout and an honest pending chip — P1.** `api.ts:119` has no timeout; `pendingDose` draws the green Given chip with "Saving…" (`Today.tsx:1011`).
- [ ] Plan: `AbortSignal.timeout(12000)` on writes (30 s on reads) mapped to the offline error; the pending chip is neutral "Saving…" with the clock icon (DESIGN.md: green is earned). Spec 003 FR-256 amended.
- [ ] Tests: unit `FR-256: a write that never answers fails as offline after 12 s`; e2e: stall `POST /api/doses`, no Given chip while pending, the error shows.

**IMP-254 Newest answer wins on Day and History — P1.** `Day.tsx:86` and `History.tsx:39` have no guard; a refresh that started before your tap can land after it.
- [ ] Plan: a `useLoader(path)` hook (newest wins, `updating`, `loadError`) used by Day, History, Trends and Report (closes IMP-191).
- [ ] Tests: unit for the hook with two answers resolved out of order; e2e: delay the first day answer, Undo, release it, the row stays open.

**IMP-255 Alerts "on" without the server — P1.** `turnOn` (`push.ts:51`) subscribes in the browser, then posts; if the post fails the browser still says subscribed and Today's amber card stays hidden.
- [ ] Plan: unsubscribe when the post fails; Today calls `resync()` once per launch and treats a failure as off. Spec 007 FR-613 amended.
- [ ] Tests: unit `FR-613: a failed subscribe leaves alerts off`; e2e: 500 on subscribe, Today shows the card.

**IMP-256 Error screen — P1.**
- [ ] Plan: a root error boundary ("Something went wrong. Reload", tab bar kept); in `send`, an OK answer with no JSON body is `server_error`. Spec 003 new FR.
- [ ] Tests: component test with a child that throws; unit `send` with a 200 HTML body rejects.

**IMP-257 App update — P1.** The page never notices a new build; a screen file fetched after a deploy fails with "Check the connection".
- [ ] Plan: a build id in the Vite build and in `/api/me`; on a mismatch reload when the app next becomes visible with no sheet open and no unsaved form; the lazy-load error says "The app was updated. Reload". Spec 003 new NFR.
- [ ] Tests: unit `shouldReload(build, server, {sheetOpen, dirty})`; e2e: a different server build id reloads once on return to the tab.

**IMP-258 Sheets keep what was typed — P1.**
- [ ] Plan: opening a sheet pushes a history entry and Back closes it (`components/Sheet.tsx`); a failed Skip or time save keeps the sheet open with the error inside (as the reading sheets do, `Readings.tsx:336`), which replaces IMP-218's close-then-show. Spec 003 FR-206 amended.
- [ ] Tests: e2e: type a skip reason, go offline, submit: sheet open, reason kept, error shown; Back closes the sheet and stays on Today.

**IMP-259 Focus on navigation — P1.**
- [ ] Plan: `Screen` focuses its `h1` (`tabIndex=-1`) when the path changes; `TimeSheet`'s error gets `aria-describedby` and `aria-invalid`; `Sheet` uses `useId` for its title. Spec 003 new FR (a11y).
- [ ] Tests: e2e: tap History, `document.activeElement` is the heading; axe on an open time sheet with an error.

**IMP-260 to IMP-264 — P2.**
- [ ] **IMP-260** `sw.js`: prune only files absent from a generated asset list; `notificationclick` navigates the open window to the alert's URL; manifest icons as separate `any` and `maskable` entries, plus `id` and `lang`. Tests: worker unit tests with a fake cache and fake clients.
- [ ] **IMP-261** Pass `new Date(serverNow())` to `lastActive`, `ago` and History's date limit. Test: extend `tests/unit/format.test.ts`.
- [ ] **IMP-262** Move `DoseRow`, the sheets and `Chip` to `src/web/components/dose/`; merge Day's `PastDoseRow` into `DoseRow` (`past` mode), which gives the day page kind tags and the same verbs (IMP-229); one `<ReadingSheets>`; a `useDoseActions` hook so Day gets the per-row busy state (IMP-174). Move `rank`, `giveAllAt`, `giveAllRow`, `pendingDose`, the undo-asks rule and `useTakenAt.check` to `src/shared/today.ts` with unit tests. Carry `{tone, code}` on notices instead of matching message text (`Today.tsx:195`, `format.ts:166`). No behaviour change: the e2e suite is the check.
- [ ] **IMP-263** One socket in `App` with a subscribe call; no polling while hidden; `Join` loaded on demand. Check: the timing marks (NFR-213) before and after.
- [ ] **IMP-264** DESIGN.md: one statement of the card rule (2026-12-14 decision) in Layout, Elevation and the Don'ts.

#### From the nightly reviews (IMP-265 to IMP-275)

**IMP-265 Zoom word-breaking — P1 (the reviewers rate it a blocker).** Reproduced on the test app at 195 px wide (a 390 px phone at 200%): "telenol" is one letter per line, the kind icon and the chip fall below, the report's From year is cut. Cause: `body { overflow-wrap: anywhere }` (`src/web/styles.css:187`, from IMP-011) lets every flex child shrink to one letter, and chips, buttons and tab words have no `nowrap`. At 320 px (the WCAG reflow width) the page is fine, so this is high zoom on a phone; a senior may well use it.
- [ ] Spec: 003 NFR-004 amended ("at 195 px wide no word, chip or button label is split; the page does not scroll sideways"); DESIGN.md Layout.
- [ ] Plan: body uses `overflow-wrap: break-word` (it does not change the minimum width); `anywhere` stays only on the report's text cells and the invite link. `whitespace-nowrap` on chips, tab words and short button labels. Dose and Schedule rows stack the time above the name when the row is under 360 px (a container query; also does IMP-235 for Largest text). Report: the range buttons wrap as whole buttons, From and To stack. Tab words at 195 px: 14 px, never split.
- [ ] Tests: e2e `NFR-004: at 195 px no text node is narrower than its longest word` on Today, Schedule, a History day and the report (measure each name, chip and tab word's box against its text width; `scrollWidth - innerWidth` is 0); the long-unbroken-name case from IMP-011 still wraps (CK for IMP-011 stays green).
- [ ] Check: test app at 195, 320 and 390 px, Normal and Largest, with the 38-letter test name.

**IMP-266 Cancel first on every early-Given sheet — P1.** Confirmed: only `careful` (insulin, early) gets Cancel first (`Today.tsx:1328` to `:1396`); for a pill hours early "Yes, given now" is the filled top button with first focus.
- [ ] Spec: 003 FR-218 amended ("when a dose is marked 15 minutes or more early, Cancel is first and has focus, for every kind"); FR-273 keeps insulin's extra warning.
- [ ] Plan: `const cancelFirst = early && !reading` drives the order, variant and `data-autofocus`; `careful` only adds the high-alert box. "Yes, given now" stays the ghost button (the reviewer's amber outline would be a new button style; DESIGN.md has none, so not taken).
- [ ] Tests: e2e `FR-218: an early medicine sheet starts on Cancel` (focus is on Cancel, Enter closes with nothing recorded); the late sheet still starts on "Given just now".

**IMP-267 A status line on Today — needs decision.** The owner removed the band on 2026-12-14 ("instead of a red banner…", "remove yesterday from the today tab"). Since then nothing on Today says a day was missed: the test app has shown "0 given, 3 not marked" for 16 days running with a calm Today. The reviewers ask for one slim line, only when it matters.
- Options: **A (recommended).** One line under the date, absent while doses are only upcoming: "All 3 given today" (done tint, check), "1 skipped today" (due tint, warning icon), and a second line "2 not marked yesterday · Review" that opens yesterday's page. Uses DESIGN.md's existing done and due colours, not the reviewer's hex values. **B.** Only the "not marked yesterday" line. **C.** Leave as is.
- [ ] If A or B: spec 003 FR-207 and FR-259 rewritten first; `statusLine()` in `src/shared/today.ts` beside `band()`; unit tests per wording (all given, some skipped, nothing given, upcoming only → none, yesterday open); e2e for the Review link.
- Related: IMP-135 (no word to anyone after the 2-hour alerts end) is still a decision, and the Dec 14 change removed what was covering for it. Example: 9:30 PM insulin never marked; the 9:00 PM summary lists it as still to come, alerts end at 11:30 PM, and from midnight it is on no screen but History and in no later summary. The cheapest alert-side half: the next evening summary names it ("Not marked yesterday: Night insulin 9:30 PM"), test `FR-507: yesterday's never-marked dose is named in today's summary`.

**IMP-268 Join request says who is asking — P1.** `GET /api/members/requests` returns the name and time only (`src/worker/routes/members.ts:46`).
- [ ] Spec: 001 FR-058 amended; decide with the owner whether the rough place is wanted (it comes free from Cloudflare's `request.cf.city`, and is only ever shown to admins of the same family).
- [ ] Plan: migration adds `join_request.device` ("iPhone", "Android phone", "Computer", from the user agent) and `place`; the card reads "iPhone · Berkeley · 9:10 PM"; when the name is the viewer's own: "Is this you on a new phone?". An admin letting in their own second phone is the normal case and stays allowed; a request under an admin's name from someone else is what the extra line is for (IMP-165a).
- [ ] Tests: API `FR-058: a request carries the device and time`; unit for the user-agent label; e2e: the admin's own name shows the question.

**IMP-269 Trends — P2.** BP marks are placed by their time (`Chart.tsx:196`), so two readings minutes apart sit on one line at 30 days, and the last one touches the right edge.
- [ ] Plan: marks closer than 8 px are spread 8 px apart; 16 px of padding on the right; a label about every 7 days; one date format across Trends, History and the report (decide which: the report's "Mon, Dec 7" or History's "Mon 7 Dec"). Spec 009.
- [ ] Tests: unit for the spreading (`two readings 5 minutes apart are at least 8 px apart`, `a spread mark never leaves the plot`).
- Needs decision (IMP-141): a shaded band and leading with the median. A fixed "normal" band is advice; the family's own BP limit (D-026) could be drawn as a line instead.

**IMP-270 Stop sheet, today's passed doses — needs decision.** Today (002 FR-134) a passed, unmarked dose of a stopped item stays until someone marks it. Options: **A.** a checkbox "Also clear today's unmarked doses", recorded as skipped with the reason "Stopped"; **B.** leave as is (Skip does it by hand). A needs 002 and 003 rows and an API test that the alerts for those doses stop.

**IMP-271 to IMP-275.**
- [ ] **IMP-271** When no bot is set up, the top card ends at "…on at least one phone below."; the Telegram card says "Telegram alerts are not set up for this app yet." (`Alerts.tsx:212`, `:330`). Test: e2e on both states.
- [ ] **IMP-272** As needed moves to right after the doses, above Log a reading. (The "Paracetamol" among the reading buttons on the test app is an Other item someone added there, not an as-needed medicine: test data.) Spec 013; e2e order check.
- [ ] **IMP-273** One time row: "Pick a time."; at the limit the counter line says "40 of 40. That is the longest a name can be." (`ItemForm.tsx:199`). Always-on counters stay (FR-255). Unit test for the message.
- [ ] **IMP-274** `/history/trends` → `/trends` and `/history/report` → `/report` (`App.tsx`); BP validation returns every field's error (`src/shared/measurements.ts:95`), unit test `400/300 gives both messages`; `scroll-padding-bottom` of the tab bar's height; "Saved 130/85."; the undone note becomes "Marked, then undone at 8:55 PM. Check before giving."; Schedule changes ends with "Doses and readings are in All activity".
- [ ] **IMP-275** Measure before changing: the timing marks (NFR-213) for a first open after hours idle, on the test app and from a phone. Likely parts: a cold Worker and D1, and the service worker's 3-second wait before it falls back to the kept page. Write the numbers here, then decide.

**Checked and not taken.**
| Review point | Why not |
|---|---|
| Invite has only Copy link (M1) | "Share link" is already the main button wherever the browser can share (`Invite.tsx:28`); the review ran in a desktop browser that cannot |
| An admin can approve their own new phone | That is the normal case (your own second phone). The real risk, a stranger asking under an admin's name, is IMP-268 |
| No Redo after Undo | Tapping Given again is the redo |
| A bad join link makes a failed request | That request is how the link is checked |
| Given and Skip not in Schedule changes | By design (IMP-142); IMP-274 adds the link to All activity |
| Banner colours (Dec 13) | The band is gone; see IMP-267 |

**Needs the owner (each reverses an earlier choice).** "Later" chip → "Due 11:40 PM" (FR-251, IMP-144) · clock times in the body font (IMP-233; the slashed zero can read as an 8, so worth a look) · words beside the kind icons (D-027; on the test app the pill reads as a chain link and the syringe as a pencil) · darker secondary text (#4A5868 is 6.7:1 already) · Larger text by default (IMP-159) · the "Loading…" word (IMP-160) · active tab as a pill · counters only near the limit (FR-255).

#### Found in this pass's browser run (IMP-276 to IMP-278)
- [ ] **IMP-276** Day page: one "Add a reading" grid like Today's (004 FR-330) and only the sections that have entries. With IMP-262. e2e: a day with no readings shows the grid and no empty sections.
- [ ] **IMP-277** After a dose's last alert (2 hours, or the snooze's end), the row drops Snooze 10 min and End alarm: they do nothing by then. `src/shared/today.ts` gives each dose `ringing`; spec 005 FR-408 amended; unit test at +1 h 59 and +2 h 01. IMP-183's question (hide them when nobody is alertable) stays the owner's.
- [ ] **IMP-278** "Which item": items on the schedule first; stopped ones under "Stopped items", only those with activity in the range shown. Spec 008 FR-722; API test.

#### Schedule and dose rules (IMP-284 to IMP-292)

**IMP-284 A pending "Start tomorrow" starts today — P1.** `current()` returns the newest version even when it is not in force yet (`src/worker/routes/schedule.ts:257`), and the next edit is written from it with `effective_from = now` (`:286`). Example: at 10:00 the dose text goes from 10 to 12 units, "Start tomorrow". At 15:00 someone fixes the name; the times did not change, so nothing asks when to start. Tonight's 8:00 PM row now says 12 units.
- [ ] Spec: 002 FR-110 amended ("an edit made while a change is waiting for tomorrow keeps that change for tomorrow").
- [ ] Plan: when the newest version is not in force yet, the new version takes `effective_from = max(now, pending.effective_from)`; the form says "This item already has a change starting tomorrow" and offers "Start everything now".
- [ ] Tests (API, `tests/api/schedule.test.ts`): `FR-110: an edit saved while a "tomorrow" change is pending does not start that change today` (today's 8:00 PM dose says 10 units, tomorrow's 12).

**IMP-285 One dose, two open rows — P1.** Insulin 8:00 AM is overdue at 9:00; its time is changed to 10:00 "Start now". Today shows 8:00 overdue and 10:00 later; after 10:00 is given, 8:00 stays red with no hint (`src/shared/schedule.ts:165`, `withMoves` at `:194` pairs only marked doses). The same after: 8:00 given, moved to 12:00, then the 8:00 mark undone. 002's edge cases only cover a new time that has already passed.
- [ ] Spec: 002 FR-139 amended ("a passed, unmarked time that was moved to a time still ahead is one dose, at the new time").
- [ ] Plan: in `dosesOn`, an open, passed, removed time pairs with the earliest added time still ahead, like FR-139 does for marked doses; the row says "Moved from 8:00 AM".
- [ ] Tests (unit, `tests/unit/schedule.test.ts`): `FR-139: an overdue unmarked 08:00 moved to 10:00 at 09:00 is one open dose`; `FR-139: undoing a moved dose leaves one open dose`.

**IMP-286 New dose text on an open dose — needs decision.** FR-109 shows the name and dose text that were in force at the dose's time. So when the doctor changes insulin to 12 units at 8:40 and the 8:00 dose is still open, its row says 10 units. Options: **A (recommended).** an open dose shows the text in force now; a marked dose keeps what it was given under. **B.** keep FR-109 and add "Dose changed to 12 units at 8:40 AM" on the row. Test for A: `FR-109: an open overdue dose shows the dose text in force now`.

**IMP-287 High-alert by more than the word "insulin" — P1.** `isHighAlert` is kind Insulin or a name containing "insulin" (`src/shared/today.ts`). "Lantus" under Medicine is in Give all and gets the plain early sheet. (IMP-266 gives every early sheet Cancel first, which covers half of this.)
- [ ] Spec: 002 new FR (a "High-alert medicine" tick on Add and Edit item, on by default for Insulin); 003 FR-273 and Give all follow the flag.
- [ ] Plan: migration adds `item_version.high_alert`; until the flag is set, names matching a short brand list (lantus, humalog, novorapid, novolog, basaglar, tresiba, toujeo, apidra, levemir) count.
- [ ] Tests: `FR-273: a Medicine named Lantus is high-alert and never in Give all`; `FR-273: the flag wins over the name`.

**IMP-288 to IMP-292 — P2.**
- [ ] **IMP-288** `src/shared/asNeeded.ts:65`: at the daily limit say the limit, not a next time; a back-dated entry says "too close to the 10:00 AM dose". Test (new `tests/unit/asNeeded.test.ts`): `FR-1305: at the daily limit the check says the limit, not a next time`.
- [ ] **IMP-289** `src/shared/alerts.ts:102`, `:138`: the snooze-over text adds the last-alert line at 2 hours or more; the group text says "on the chart"; `tests/unit/backlog.test.ts:20` asserts the old wording. Test: `FR-413: a snooze-over at or after 2 hours says it is the last alert`.
- [ ] **IMP-290** `src/shared/trends.ts:96`: today's bar is drawn but left out of the average and median ("so far today" beside it). Test: `FR-803: today's running total is not in the daily average`.
- [ ] **IMP-291** `src/worker/routes/today.ts:119`: accept a given time back to 2 hours before the dose, across midnight (do with IMP-252, same rule). Test: `FR-216: a 00:10 dose may be recorded as given at 23:55 the evening before`.
- [ ] **IMP-292** `src/worker/routes/schedule.ts:322`: match a marked dose to its time by instant, not by reading the clock time back. Test in `tests/api/dst-gap.test.ts`.

#### Code and specs that drifted, and tests (IMP-293, IMP-294)

**IMP-293 — P1.** The owner's 2026-12-14 changes (no band, yesterday's never-marked doses off Today) were made in the web app only. The server still marks those doses `missed` and sends them (`src/worker/routes/today.ts:66`); `band()` still builds "Not marked yesterday" and "Nothing due yet"; `tests/unit/today.test.ts:211` and `tests/api/review-fixes.test.ts:42` assert the old rule; `sdd/specs/003-today/validation.md` rows for FR-259 and FR-207 are ticked with the old evidence. Today hides the band with `b.headline !== 'Nothing due yet'` (`Today.tsx:916`), so a wording change would bring it back.
- [ ] Plan: decide IMP-267 first, since it rewrites the same rule. Then the rule lives in `src/shared/today.ts` only (`band()` returns `shown`), the dead `missed` path goes or feeds the new status line, and the tests and validation rows follow.
- [ ] Tests: `FR-207: no band while doses are only upcoming` and `FR-259: yesterday's never-marked dose is not in Today's list` as unit tests of the shared rule, replacing the two stale ones.

**IMP-294 — P1.** Counted by script against the test titles: 003 has 78 requirement ids, 13 in no test title at all (FR-223, FR-264, FR-278 to FR-283, five NFRs); 002 has 9 of 43; 010 has 9 of 25; 007 has 8 of 18; 005 has 3 of 15 (FR-408, NFR-401, NFR-402); 013 has 3 of 11. Every id has a validation row, so the gap is tests, not the table.
- [ ] Write the missing ones for 003, 005 and 013 first (dose safety and reminders), named by id.
- [ ] New tests for behaviour nothing covers: the 25-hour autumn day (doses, alerts, summary hour, as-needed "24 hours": also IMP-189); `summaryText` with a dose after the summary hour and at the 4,096-character cut; one seeded range where the report's totals, History's sums and `daily_summary.csv` are asserted equal.
- [ ] e2e: 15 tests skip themselves near midnight and one always skips (`tests/e2e/dec13.spec.ts:237`); give the e2e server a settable clock (the API tests have `setClock`) so midnight and the DST days run end to end, and IMP-252 can be tested there.
- [ ] With IMP-280: 25 of 90 test files are named by date or batch and 54 of 560 titles have no requirement id; fold them into feature files (`today-band`, `schedule-moves`, `as-needed`, `summary`) with no logic change.

#### Process (IMP-279, IMP-280) and the assistant connector (IMP-281, IMP-282)
**IMP-279 — P1.** `main` is ten or more commits behind the branch Dad's app was deployed from (`review-dec10`, which has no upstream), and the working tree mixes that with the uncommitted 014 spike. A lost laptop loses the code that is live. There is no CI.
- [ ] Push `review-dec10` and open a PR to `main` (owner's go-ahead); keep the 014 spike on its own branch.
- [ ] `.github/workflows/gate.yml`: Node 22, `npm ci`, typecheck, lint, test on every push; e2e with Playwright's Chromium on PRs.
- [ ] `deploy` refuses to run from a dirty tree or a commit that is not pushed (a small check in `scripts/`).

**IMP-280 — P2.**
- [ ] One pass over the rows that still say `review` (IMP-014, IMP-025, IMP-186 to 188, 194, 198 to 224): most were deployed to Dad's app on 2026-12-14; check each on the test app and mark it done, or say what is left.
- [ ] Replace "Now working on" and "Done and left" (Dec 7 and 8) with a short count taken from the Status columns; set `sdd/product/mission.md` and `tech-stack.md` (both say DRAFT, 2026-12-06) to approved or say what is still draft; the validation headers for 001 to 012 still say "155 tests"; 013 has no `plan.md`.
- [ ] Name new test files after the feature, not the date (`review-dec11.test.ts`, `audit-dec13.test.ts`): CLAUDE.md asks for requirement ids, and a date says nothing about what broke.

**IMP-281 — P1 before 014 leaves the test app.** Spec 014 asks for an "AI assistants can log" switch (FR-1401), a list with Disconnect (FR-1405) and a rate limit (FR-1434); none is built (`src/worker/mcp/server.ts:94`, `routes/connect.ts:109`). `/oauth/register` writes to KV for anyone (`index.ts:110`), so a script can use up the day's KV writes.
- [ ] Build FR-1401 and FR-1405 before any write tool; a per-address counter in front of `/oauth/register`.
- [ ] Tests: `FR-1401: /mcp refuses while the setting is off`; `FR-1405: a removed member's token gets 401 on its next call`; `FR-1405: Disconnect revokes the grant`; `FR-1402: the 6th registration from one address in 10 minutes is refused`.

**IMP-282 — P2.**
- [ ] `get_day` refuses a date that does not exist (`2026-02-30` is read as 2 March today, `mcp/server.ts:63`: use `realCareDate`), test `FR-1411: get_day refuses 2026-02-30`; the summary says "his time" and "Urine today" for any person and any day, and "ml" for "mL" (`src/shared/agent.ts:102`); as-needed items carry their last dose and limits (FR-1411).
- [ ] CSP and `frame-ancestors 'none'` on the consent page; `/mcp` answers 404 JSON where there is no KV; API tests for `/oauth/authorize` and `/mcp`; confirmations for writes stay on the server (FR-1415), since notes and item names typed by the family reach the model.


### IMP-316 to IMP-318, IMP-299 to IMP-306 (market research, 2026-12-23, source `MR`)

> Carried over on 2026-12-25 by the release-dec25 session: this section and the next (`O24`) were written in the main folder on `agent-mcp-spike` and never committed, so the merged tracker did not have them. Statuses below were brought up to date on 2026-12-25.

**What this is.** The owner's pasted market report, checked against the apps' own pages, their App
Store screenshots, medical papers and this repo; then a verdict on every feature: have, wait, or
leave out. It builds on `sdd/product/competitors.md` (2026-12-13), whose first lessons are already
built (evening summary, as-needed medicines, Give all, "on time"). Nothing here is built yet.

**The short answer.**
1. The app already has most of what the report calls white space. The gap to rivals is not
   features; it is proof that a reminder arrives. **IMP-238, IMP-239 and IMP-240 (P0) come before
   everything below.**
2. Four additions are worth it soon: reminders that do not ring every phone at minute 0 (IMP-306),
   which insulin it is (IMP-316), medicines that are not daily (IMP-317), and a way for a far-away
   sibling to act on an alert (IMP-318).
3. Seven small ones can follow (IMP-299 to IMP-305). About twenty things rivals have should stay out.

#### What the report got wrong or missed

| Report says | What the source shows |
|---|---|
| Sipcare is "best-in-class" for urine output, with net balance, a urine-colour scale and CSV | **Not on its pages.** They describe a drinks log only (water, tea, juice, soup), kept on one phone: [product](https://www.shadowfetch.com/apps/sipcare), [support](https://www.shadowfetch.com/apps/sipcare/support) |
| No app combines medicines, vitals and urine | **IntakeOutput** logs urine, other output, intake, vitals and medicines, synced between web and iPhone, with CSV and reports: [site](https://intakeoutput.com/). Its pages show no missed-dose alert to family. It is one account, not named members, as far as the pages say |
| (absent) | **CircleCare is the closest rival and is not in the report.** It alerts at 15 min, then caregivers at 30, everyone at 1 hour, on every plan; shows who marked a dose; has as-needed medicines, vitals and a 7 PM update: [site](https://circlecare.app/), [App Store](https://apps.apple.com/us/app/circlecare-family-caregiver/id6757629684). Free for one caregiver, then $6.99 a month. New: 14 ratings |
| DoseAnchor escalates 30 min, then 60 min | True, but paid ($4.99 a month), Android only so far, and its page gives family a view-only log; whether they can mark is not stated: [site](https://doseanchor.com/) |
| Hero cannot dispense insulin | Its page rules out liquids, half pills and refrigerated medicines and does not name insulin: [llms.txt](https://herohealth.com/llms.txt) |
| BP, insulin and urine totals are "clinically inseparable" | No source found. Dad needs all three; that is reason enough |
| "4 distinct roles" with a view each | Not needed: one screen serves all. What differs by person is which alerts they want (IMP-306) |

**White space that is really left:** any family member can mark (not just view), the alerts reach a
chat the family already uses, urine totals sit beside doses, nothing is ever erased, and it is free.

#### Their screens, and what to take

Seen as App Store screenshots only (marketing pictures; no app was installed or used).

| App | What the screen does | Take | Leave |
|---|---|---|---|
| CircleCare | "Today for Margaret", one "Next up" list; "Marked taken by Tom · 8:04 AM"; medicines grouped Morning to Bedtime | We match the first two. Clock-time order is better for us: insulin at 8:00 is not "morning" | Small grey text; two rows of tabs (Calendar, Meds, Tasks, Notes, then icons) |
| Medisafe | Doses under a time heading with "Mark all doses"; a week strip on top; a miss alert with **Text, Call, Email** | The Call button (IMP-318). "Mark all" is our Give all | Four tabs plus "More"; a weekly percentage |
| MyTherapy | Confirm or Postpone on the lock screen; "Confirm all"; low-stock reminder with a threshold | The low-stock idea, simpler (IMP-300) | Lock-screen Confirm (see below) |
| Hero | One big block for the dose due now, the rest of the day quiet beneath | Already ours: due and overdue first, solid button only when due (FR-264, FR-265) | Slide to confirm; confetti at 100% |
| CareClinic | A wall of 8 or more tiles (mood, sleep, cycle, nutrition…); forecasts of flare-ups | Nothing. It shows what our "Log a reading" grid turns into if every reading gets a tile | Everything on one screen; predictions |
| Caring Village | A feed to post in, pill photos, "I'll do it" buttons, an AI that sums up the journal | "I'll do it", only for a late dose (IMP-318, option B) | Feed, tasks and chat: a second WhatsApp |
| IntakeOutput | The family makes its own quick buttons with amounts filled in; a parent's review calls them one of the most useful parts | Own urine amounts (IMP-302) | Seven entry types |

#### Should have: new tasks

| ID | Task | Pri | Status | Source |
|---|---|---|---|---|
| IMP-306 | Every phone rings for every dose at its time, siblings abroad included; let each person choose "when due" or "only when late" | P1 | needs decision | MR (confirmed in `lib/alerts.ts`: no per-person choice) |
| IMP-316 | Insulin is saved as just "Insulin": ask which one, as written on the pen | P1 | built (2d58a46: 002 FR-104, CK-316; found already built 2026-12-25) | MR (002 FR-104, `DEFAULT_NAME`) |
| IMP-317 | Medicines that are not daily: chosen weekdays, every N days, and an end date | P1 | needs decision (002 §11: the owner chose every day only) | MR, competitors.md 3 |
| IMP-318 | A sibling abroad gets "Insulin is overdue" and can do nothing in the app: Call, or "I'm on it" | P1 | needs decision | MR; mission §3 "being able to nudge someone" has no requirement |
| IMP-299 | Injection site: optional, asked after Given, showing the last one | P2 | needs decision (splits IMP-031) | MR |
| IMP-300 | "Runs out around" date per medicine, with a reminder a week before | P2 | needs decision (002 §11 left stock out) | MR, competitors.md 8 |
| IMP-301 | Blood pressure for the doctor: morning and evening averages; a second reading in one go | P2 | averages built (2026-12-25: 010 FR-941) · needs decision (second reading) | MR |
| IMP-302 | Urine quick amounts are fixed at 100, 200, 300, 400 mL; let the family set their own | P2 | built (2026-12-25: 004 FR-352, 008 FR-741, migration 0029; admins, on Family) | MR (`QUICK_VOLUMES`) |
| IMP-303 | One-page medicine list to print for a hospital visit or a relief carer | P2 | built (2026-12-25: 010 FR-938 to FR-940; not printed on real paper) | MR |
| IMP-304 | A note for the next person ("ate little, dizzy after lunch") has no obvious place | P2 | built (2026-12-25: 004 FR-351, a Note pick, 200 characters; the evening summary prints the text) | MR |
| IMP-305 | iPhone notifications probably show no Snooze or End buttons; check, and say so in Help | P1 (with IMP-240) | todo · owner action (a real iPhone) | MR |

**Order.** IMP-238 to 240 with IMP-305 → IMP-316 with IMP-287 (same form) → IMP-306 → IMP-318 →
IMP-317 → the P2 rows. IMP-317 touches dose rules, so IMP-284 and IMP-285 go before it.

**IMP-306 Who rings when — P1, needs decision.**
*Why have it:* with 8 dose times a day, a sibling's phone rings 8 times a day for doses that are
nearly always given. People then mute the app, and the overdue alert, the one that matters, is muted
too. CircleCare and DoseAnchor both stage their alerts. *Why be careful:* if everyone picks "only when
late", nobody is reminded on time.
- **A (recommended).** On Alerts, each person picks "When a dose is due, and if it is late" (default,
  as now) or "Only if it is late" (from +30 min). At least one phone must stay on "when due"; the
  last one cannot switch without a warning. The Telegram group is unchanged. **B.** A named first
  person, then everyone (the roadmap's rota): needs someone to keep it up to date. **C.** Leave as is.
- [ ] Spec: 005 FR-401 amended, new 007 FR; roadmap "On-duty rota" row points here.
- [ ] Plan: a column on `member` (`alert_from`: `due` or `late`); `deliver` and `deliverGroup` leave those members out at stage 0 only. "Who gets alerts" (FR-616) shows each choice.
- [ ] Tests: `FR-4xx: a member on "only if late" gets nothing at 0 min and the alert at 30`; `FR-4xx: with nobody on "when due" Alerts warns`; retries (FR-409) follow the same rule.

**IMP-316 Which insulin — P1.**
*Why have it:* mixing up two insulins is a known mistake at home. One US poison centre reviewed 652
such cases over 11 years; 89% of the calls came from homes
([Glogan 2013](https://doi.org/10.1016/j.jemermed.2013.01.032)). Our form fills in "Insulin", so two of
them look the same on Today. *Limits:* most of those cases ended well, and the app cannot see the pen.
- [ ] Spec: 002 FR-104 amended: Insulin starts with an empty name, "Name on the pen (for example Lantus)"; the dose text asks for units. Existing items keep their names; Edit shows a hint when the name is only "Insulin".
- [ ] Plan: `DEFAULT_NAME` keeps BP check only; two insulins on the schedule with the same name warn (FR-151 already does this). No new tap on Given. An item of kind Insulin stays high-alert whatever its name. Do it with IMP-287, which covers insulin entered as a Medicine.
- [ ] Tests: `FR-104: an insulin needs a name typed by the member`; e2e: two insulins at 9:00 PM show different names and doses.

**IMP-317 Not every day — P1, needs decision.**
*Why have it:* a weekly tablet or a 7-day antibiotic cannot be entered truthfully. As a daily item it
rings on the wrong days and invites a dose that is not due, or it fills the doctor's report with
"skipped". Hero's schedule shows "Mon, Wed, Fri" as standard. *Why wait:* it changes the rule
that every count, alert and report uses, so it is the riskiest item here.
- **A (recommended).** Weekdays and an optional last day first; "every N days" after. **B.** All three together. **C.** Stay daily; Help says to stop a course by hand and use as-needed for weekly ones (which never reminds). If Dad takes nothing like this, choose C until he does.
- [ ] Spec: 002 new FRs and §11; 003, 008, 009, 010 say "due that day".
- [ ] Plan: `item_version` gains `days` (null = every day) and `last_day`; the only code that decides is `dosesOn` in `src/shared/schedule.ts`. The Schedule row reads "Mondays"; the form shows "Next: Mon, Dec 28".
- [ ] Tests (unit, first): each weekday; a last day in the past, today, and on a clock-change day; a change of days "Start tomorrow"; `FR-1xx: History, Trends and the report count no dose on an off day`; no alert on an off day.

**IMP-318 Act on a late dose from far away — P1, needs decision.**
*Why have it:* the mission promises a nudge and there is none. The app already sends up to 8 alerts for
one dose, so a ninth push would add nothing; a phone call would. *Risks:* phone numbers are private
data; "I'm on it" can make others relax while nobody gives the dose.
- **A (recommended).** A member may add their own phone number. An overdue row and its day show "Call Ayesha" (`tel:`), for people who added one. Free, and it works on any phone. **B.** A, plus "I'm on it": shows "Ayesha is on it · 8:42 PM" to everyone and never stops or delays an alert (D-015). It adds a fifth button to a row that already has four, so it would replace End alarm in the row. **C.** Neither.
- [ ] Spec: 001 (number: optional, own only, admins can remove, visible to members, never in logs or alerts; listed in the export's README), 003 new FR. With 016: visible only inside its circle.
- [ ] Tests: `FR-0xx: only the member sets their number`; `FR-2xx: Call shows only on an overdue dose`; axe on the row; B: `FR-4xx: "I'm on it" changes no alert`.

**IMP-299 Injection site — P2, needs decision (from IMP-031).**
*Why have it:* injecting in the same place causes lumps under the skin, which disturb how insulin is
absorbed. In a pooled analysis about 42% of insulin users had them
([Wang 2021](https://doi.org/10.1016/j.therap.2021.04.002)); poor rotation was the strongest risk factor,
odds 8.9 times higher ([Mader 2025](https://doi.org/10.1177/19322968251325569)). Several carers cannot
know where the last one went. MyTherapy has it. *Why it might be left out:* one more question on the most
urgent row, and no value if only half the carers answer.
- **A (recommended, if Dad's nurse or doctor says rotation matters).** Per insulin item, off by default. After Given is saved, the row offers "Where? Belly left · Belly right · Thigh left · Thigh right · Arm left · Arm right", with "Last: belly left". Skipping it is fine; the dose is already saved. It says where the last ones went, never where to inject next. **B.** Leave out.
- The rest of IMP-031: **units given** waits for the doctor to ask (roadmap); **glucose** is done (Blood sugar, 012 FR-1113).

**IMP-300 Runs out around — P2, needs decision.**
*Why have it:* running out on a weekend is a missed dose nobody can fix. Medisafe, MyTherapy, Hero,
DoseAnchor and CareClinic all have refill reminders. *Why not a pill count:* a count is wrong after the
first dropped pill, half tablet or unlogged dose, and a wrong count is worse than none.
- **A (recommended).** One optional date per item, "Runs out around"; 7 days before, a line in the evening summary and an amber line on Schedule until someone changes the date. No push. **B.** A counted stock. **C.** Leave to the pharmacy or a phone calendar.
- [ ] Tests: `the summary names an item 7 days before its date and stops once the date moves`.

**IMP-301 Blood pressure the way doctors read it — P2.**
A summary of the 2025 US guideline asks for two readings in the morning and two before bed
([AAFP](https://www.aafp.org/afp/2026/1000/practice-guidelines-hypertension-aha-acc)); a 2020 Taiwanese
consensus says two readings, twice a day, for 7 days
([Lin 2020](https://doi.org/10.6515/ACS.202011_36%286%29.20201106A)). Our report gives one average for all.
- [ ] Averages (todo): the report adds "Morning (before noon)" and "Evening (from 5 PM)" with count, average and median, in Dad's time. No label or band (004 FR-309). Tests: `FR-9xx: a 11:59 AM reading is morning; 12:00 PM is in neither`; the overall average is unchanged.
- [ ] Second reading (decision): after saving, "Add a second reading" opens the sheet again. Only if Dad's doctor wants pairs; otherwise it is an extra tap twice a day.

**IMP-302 Own urine amounts — P2.** Containers differ; a wrong preset means typing every time.
- [ ] An admin sets four amounts (1 to 2,000 mL, in rising order) under Family → Settings; the defaults stay 100, 200, 300, 400. They stay put: buttons that reorder themselves by use would cause wrong taps. Spec 004; test `NFR-301` still ≤ 3 taps.

**IMP-303 One-page medicine list — P2.** The report covers 30 days and is long. In an emergency room
or for a relief carer the question is "what does he take, and what has he had today?".
- [ ] Doctor report → "Medicine list": name, dose, times, as-needed limits, each item's last given time, and blank boxes for today, so it is also a paper fallback when the internet is down. Print only; no new data. Allergies, conditions and the doctor's number would be new health data: ask the owner first. Spec 010; tests: stopped items are absent, the page fits one sheet with 12 items.

**IMP-304 A note for the next person — P2.** A review of 36 studies lists communication between carers
among the causes of medicine mistakes at home (most of the studies were of parents and children):
[Parand 2016](https://doi.org/10.1371/journal.pone.0167204).
- [ ] No new feature: add **Note** to the picks on "Add a reading" (004 FR-346). It is an Other item with no unit, so Today, History and the report show it already. Check that the evening summary prints the text and not only a time. Raise the limit from 80 to 200 characters for this pick only. If it goes unused for a month, drop it.

**IMP-305 iPhone alert buttons — P1, part of the IMP-240 check.** 007 FR-606 promises Snooze and End on
the notification. OneSignal's guide lists [no buttons for Safari](https://documentation.onesignal.com/docs/en/action-buttons.md),
and no Apple page was found saying they work.
- [ ] On a real iPhone: are the buttons there, on a long press too? If not, FR-606 says "where the phone supports it" and Help says "On an iPhone, tap the alert to open the app". A tap must land on that dose (IMP-260).

#### Open decisions this research helps with

| Task | Recommendation from the market |
|---|---|
| IMP-123 snooze | **B: a snooze never delays the 30-minute family alert.** Repeated snoozes can hide a missed insulin from the family |
| IMP-135 after the last alert | **B, inside the evening summary:** name yesterday's never-marked doses. Cheaper than a new alert, and CircleCare and DoseAnchor both send a daily summary |
| IMP-267 status on Today | **A.** Rivals show missed days in a week strip; one slim line says it with less on the screen, which is what the owner asked for |

#### Wait: good ideas, not yet

| Feature | Who has it | Why wait | Bring it back when |
|---|---|---|---|
| Units actually given | MyTherapy, InPen (competitors.md 5) | Owner chose given or not given (D-005); a typed number is a new way to be wrong | The doctor asks |
| Drinks and net balance | IntakeOutput, Sipcare | Doubles the logging, and a half-logged intake gives a false balance | The doctor sets a fluid limit |
| Another language | CareClinic, MyTherapy | English only (D-011). Would help more than any feature if a carer reads little English | A carer needs it |
| Phone calls or texts for a missed dose | Report says Hero (not found on its page) | Costs money per message; IMP-318 gives a free call by a person | Push and Telegram both prove unreliable |
| Saving readings while offline | CareClinic | Needs IMP-247 first, or a retry doubles a urine amount. **Never for doses** (see below) | IMP-247 is done and the caretaker's signal is poor |
| Voice logging | CareClinic, IntakeOutput (Siri) | **No longer waiting:** the owner asked for it on 2026-12-24, see IMP-308 to IMP-311 | |

#### Should not have

| Feature | Who has it | Why it stays out |
|---|---|---|
| Marking doses offline | CareClinic syncs later | Two phones could each show insulin as not given, and it is given twice. A refused tap (FR-220) is safer than a queued one |
| "Given" on the lock screen or in Telegram | MyTherapy (lock screen) | Skips the checks for early, repeated and high-alert doses, and is easy to tap by mistake. In a group chat it also needs each Telegram user tied to a member |
| Insulin dose calculator, dose advice | Diabetes apps | A wrong number can do serious harm, and it moves toward a regulated device. FDA names medicine tracking and reminders among the [low-risk functions it does not enforce on](https://www.fda.gov/media/80958/download); stay there. "Record, don't advise" |
| Drug interaction warnings | Medisafe, Hero | Needs a paid, current drug database. Even pharmacy systems [flag unimportant ones and miss real ones](https://pmc.ncbi.nlm.nih.gov/articles/PMC3005877). The pharmacist does this. IMP-303 gives them the list |
| AI care advice, flare-up forecasts | Caring Village, CareClinic, CircleCare | Interprets readings; one confident wrong answer costs more than all the right ones save |
| Labels such as "high" or "low" | Many | 004 FR-309. The family's own limit (D-026) covers the real need |
| Chat, feed, photos | Caring Village | The family has Telegram and WhatsApp. A second place means messages missed in both |
| Shared calendar, tasks, rides, meal rota | CircleCare, Caring Village, Lotsa | Another product. A phone calendar does it, and every extra tab hides Today |
| Shift planner | CircleCare (paid) | One caretaker. IMP-306 solves the noise without a rota to maintain |
| Document vault, insurance cards | Caring Village, CircleCare | Raises what a leak would cost, for papers needed a few times a year |
| Mood, symptom, sleep and wellness trackers | CareClinic | Owner already called Today congested. "+ Add new" lets a family add the one thing it needs |
| Pill photos, camera entry, pill identification | Hero, Caring Village | Photo storage and stale pictures; a wrong identification is dangerous. The name and dose text are enough for a handful of items |
| BP cuff, glucose meter, Apple Health, hospital records | Medisafe, CareClinic | Web apps cannot read Apple Health; pairing breaks and duplicates entries. Mission non-goal |
| A native app | All of them | Store reviews, two codebases and fees, for one family. Revisit only if IMP-240 shows push cannot be trusted |
| Smart dispenser | Hero (from $29.99 a month) | Cannot hold what Dad needs most, by its own exclusions |
| View-only family | DoseAnchor free plan | Whoever is with Dad must be able to mark it |
| A different home screen per role | Report's idea | Four screens to test, and people on the phone together would see different things |
| Slide to confirm, extra confirmations | Hero | Slides are hard for stiff hands. Undo, plus questions only when something is odd, is better |
| Streaks, scores, confetti | Hero, CareClinic (as shown in their screenshots) | Rewards marking, not giving. A carer keeping a streak has a reason to tap Given |
| Ads, paid tiers | MyTherapy, Medisafe, CareClinic | An alert behind a paywall is a missed alert |

#### Rules to hold every new idea to
1. It helps the person with Dad do or record something, or tells the family something they can act on.
2. It adds no tap to Given, and no permanent row or tile to Today.
3. It never makes a dose easier to give twice, or a missed one easier to hide.
4. If it is ignored for a month, nothing becomes wrong. (A pill count fails this.)

**Not checked.** No app was installed. Google Play pages were not read. Medisafe's "about 1 hour"
Medfriend delay comes from [a third-party guide](https://www.choosingtherapy.com/apps-for-medication-management/),
and Guava, Snug, Caily, ianacare, Lotsa and CaringBridge were taken from the report unchecked. Papers
were read as abstracts, found through PubMed; the AAFP, FDA, OneSignal and pharmacy-software points
come from search summaries of those pages. The noon and 5 PM cut-offs in IMP-301 are a proposal. Prices are from December 2026.

### IMP-307 to IMP-315 (owner's future plan, 2026-12-24, source `O24`)

**What the owner asked for.** (1) A Google account for each family that holds admin access, a
separate database for each so families cannot see each other, and the PIN and invite links made from
that account. (2) A Speak button: say "I collected 100 ml of urine, higher pressure 100, lower 70"
and have it entered. Full plans, tests and risks are in the specs; this is the working list.

| ID | Task | Pri | Status | Where |
|---|---|---|---|---|
| IMP-307 | Clear the numbering clash before any of this is built | P1 | done: Google sign-in is now 018 (FR-18xx), decisions are D-048 and D-049, market-research rows are IMP-316 to 318 | below |
| IMP-308 | Speak: spike with real phones and 60 phrases, go or no-go | P1 | done with computer voices (017 validation); real phones and voices with the pilot | 017 TG-1700 |
| IMP-309 | Speak: urine, BP and Other readings, checked before Save | P1 | built, on the test app (cc42ef69); Dad's app waits for the owner's try on a real phone and the commit | 017 TG-1701 to 1704 |
| IMP-310 | Speak: doses, never insulin as part of a group | P2 | built by the Speak session (bf4be77, 32570a9: 017 FR-1740 to FR-1747, migration 0027) | 017 TG-1705 |
| IMP-311 | Speak: a one-button phone for Dad | P2 | needs decision (017 Q4) | 017 TG-1706 |
| IMP-312 | Google sign-in for admins; PIN and invite links made from it | P1 | needs decision (018 Q5) · spike code exists, waits for the owner's Google Cloud project | 018, FR-1835 to 1837 new |
| IMP-313 | A database per family: spike, go or no-go | P1 | todo, after IMP-307 | 016 TG-1610 |
| IMP-314 | Many families, each in its own database | P1 | blocked on IMP-312, IMP-313 | 016 §8 |
| IMP-315 | Move Dad's data into his own database | P1 | blocked on IMP-314 and the owner's go-ahead | 016 TG-1613 |
| IMP-321 | Companion: trial of the voice AI with a made-up person | P1 | done: English and Urdu, 28 of 28 | 019 TG-1900 |
| IMP-322 | Get help: an alarm button that needs no AI | P1 | done, on Dad's app (cb055263), off | 019 TG-1901 |
| IMP-323 | Companion for Dad, on Today and on his own phone | P1 | built and on Dad's app (cb055263), off · left: his own locked phone, memory, a pilot | 019 TG-1902 to 1906 |

**Order.** Reminder work already in progress → IMP-307 → 308 → 309 → 312 → 313 → 314 → 315; 310 and
311 after 309 has been used for two weeks. Speak goes first because it helps Dad now, needs no new
sign-in and can be dropped cheaply if the spike fails. If a second family is waiting, swap: 312 to
315 first.

**IMP-307 — P1.** This folder and the merged branch (`build-dec23`, `combine-dec24`) grew apart.
- [ ] Two specs are numbered 015, and both use FR-15xx: Emergency info (merged, on the test-app branch) and Google sign-in (uncommitted here). Renumber the uncommitted one, with its tests.
- [ ] IMP-296 and IMP-297 mean different things in the two trackers.
- [ ] Migrations go up to 0021 on the merged branch; 016 to 018 take the next free numbers, not the ones first written.
- [ ] 014, 016, 017 and 018 are uncommitted: a lost laptop loses them. Commit them to a branch (owner's go-ahead).

**What to do and not to do**
| | Do | Do not |
|---|---|---|
| Google | Let each admin link their own account, two at least; know them by Google's id | Share one Google password; match by email; make the caretaker use Google |
| PIN and invites | Make the PIN at random, show it once; give it by phone | Put the PIN in the invite message, or show an old one again |
| Databases | Test that family A can never reach B before adding features; copy, count and compare when moving Dad | Put names or readings in the shared directory; promise that the operator cannot see data |
| Speak | Show what was understood and wait for Save; leave a gap when unsure | Save by itself; keep recordings; guess a number; take insulin from "all medicines done" |

**How it is tested**
| Part | Unit | API | On the phone screen | By hand |
|---|---|---|---|---|
| Google and PIN | sign-in checks with a test key; no easy PINs | fake Google; each admin route with and without it | link, sign in, new PIN; the family's path unchanged | real sign-in on an installed iPhone |
| Databases | the database stand-in answers as D1 does | two families, every route; a failed update or sweep in one leaves the other working | switch between two circles | restore one family; speed; rehearse Dad's move on a copy |
| Speak | number words, units, times, limits, a number nobody said | fake model: bad answers, timeouts, all-or-none, nothing kept | fake microphone: record, fix, save, cancel, refused | 60-phrase accuracy run; real voices, television on |

Tests are named by requirement (`FR-1722: …`), use the fixed clock, and never call Google or a real
model in `npm test`.

**Not checked.** Nothing was built or run. Provider facts are from Cloudflare, MDN, WebKit and caniuse
pages read on 2026-12-24; whether an installed iPhone app can record, and whether the speech model
takes its file, are not stated there and are the first things IMP-308 tests. One Cloudflare page now
gives the free plan 1,000 database queries per call, not the 50 that D-040 and 016 cite; $5 a month
is still advised for the write and CPU limits, but check it again before paying.

---

### IMP-330 to IMP-363 (independent review, 2026-12-24, source `R24`)

**How it was done.** A fresh worktree from `speak-companion` (e146914), the newest line: the main folder
was 103 commits behind it. Gate, three read-only code reviews (server, shared rules, web; Speak and
Companion left to their own session), the app run on a new local database at 375 and 320 px, light and
dark (16 screens: no sideways overflow, no control under 44 px, no text under 18 px, no field without a
label; about 60 bad-input API calls, none answered 500; three Given taps at the same moment saved one),
and the browser suite with installed Chrome.

**What held up.** Admin-only routes, circle scoping, forged and old cookies, the Origin and JSON checks,
dose writes under a race, the sweep's stages and retries, token redaction, no `Date.now()` outside the
clock, no PIN or token in a log line. Day and dose maths over every IANA zone and change day through
2027, and 50,000 random edits and marks: no dose lost, doubled or hidden.

**Built in this pass** (branch `review-dec24`; spec rows first; not committed, not deployed).

| ID | What was wrong | P | Status | Spec, test |
|---|---|---|---|---|
| IMP-330 | `npm test` failed on a clean checkout (4 isolation tests): the `/auth/google/*` walk needs the built page in `dist`, and the gate's `test` job does not build. Tests now bring their own page | P1 | built | `tests/setup.ts` |
| IMP-331 | A developer's own `.dev.vars` reached the tests: with a real `GEMINI_API_KEY` there, 8 Speak tests failed and a test could call the real model. The optional secrets are empty in the test config | P1 | built | `vitest.config.ts` |
| IMP-332 | A dose due 12:00 AM and given at 1:57:40 said "1:57 AM · 1 hour 58 minutes late". Early and late are counted in whole clock minutes | P2 | built | 003 FR-218 |
| IMP-333 | The service worker kept any HTML answer as the app's page: after connecting an assistant, a weak-signal open showed the Allow page instead of Today | P1 | built | 003 NFR-206 |
| IMP-334 | Sign out showed the signed-out screen when the request had failed; a reload was signed in again, with alerts off | P1 | built | 001 FR-028 |
| IMP-336 | Alerts: "No connection" stayed above the settings after Try again worked | P2 | built | — |
| IMP-337 | A tap on the open tab added a Back step each time | P2 | built | 003 FR-287 |
| IMP-338 | All activity: Show more under a filter that then changed put the old filter's rows under the new one | P2 | built | 008 FR-722 |
| IMP-339 | An app opened with no signal stayed on the error until Try again was tapped | P2 | built | 003 FR-209 |
| IMP-340 | Edit an item: if today's doses could not be read, the Start now question lost its "already marked" warning without a word | P1 | built | 002 FR-110 |
| IMP-341 | The live socket never noticed a dead connection (Wi-Fi to mobile data): an open History day stopped updating | P2 | built | 003 FR-209 |
| IMP-342 | A typed "1,200" was saved as 1.2 | P2 | built | 012 FR-1115 (new) |
| IMP-343 | On the clocks-back night a time picked in the repeated hour was saved an hour early, and an as-needed "next from" came an hour early | P1 | built | 003 FR-284, 013 FR-1312 |
| IMP-344 | IMP-194 again: "Ali" plus U+061C, U+034F, U+FE0F, a tag or a Khmer invisible vowel was a second "Ali" | P2 | built | 001 FR-067 |
| IMP-345 | A BP alert limit of 261 to 300 (or 161 to 200) could be saved and could never alert | P2 | built | 004 FR-340 |
| IMP-346 | An emergency phone number took tabs and line breaks | P2 | built | 015 FR-1507 |
| IMP-347 | Edge cases the rules get right had no test: 45-minute zones, the year's end at +13:45, 29 February, a gap at the end of the day, a two-hour gap, NaN and Infinity readings, odd instants and zones | P2 | built | `tests/unit/edge-dec24.test.ts` |
| IMP-348 | **A sign-in request outlived a PIN change**: one already let in, or still waiting, got a phone in without the new PIN (D-044) | P1 security | built | 001 FR-017 |
| IMP-349 | Removing a reading while its BP check's time was being changed left the check Given with no reading | P2 | built | 003 FR-262 |
| IMP-350 | `POST /oauth/authorize` with a body that is not a form answered 500, signed in or not | P2 | built | 014 FR-1403 |
| IMP-358 | `npm run lint` in the main folder fails with 1,257 errors: it reads the other sessions' worktrees under `.claude/` | P1 | built | `eslint.config.js` |

**Was left, no decision needed** (built 2026-12-24 in the second commit, except what the rows say is open).

| ID | What | P | Status |
|---|---|---|---|
| IMP-335 | Requirements no test names: 007 NFR-601 · 008 FR-730 · 009 FR-830, FR-848, NFR-803 · 010 FR-903 to FR-905, FR-930 · 011 FR-1012 · 015 FR-1504, NFR-1502 · 018 FR-1855, FR-1860, NFR-1802, NFR-1803 | P2 | part built: named or newly tested: NFR-601, NFR-803, NFR-1803 (`tests/unit/tooling.test.ts`), FR-848, FR-903 to FR-905, FR-1012 (new check in CK-1009), FR-1504, NFR-1502. FR-730, FR-830, FR-930 stay a benchmark, not a test (run 2026-12-24: History 30 days 1.9 ms, Trends 90 days 5.0 ms, report 90 days 5.1 ms, 366 days 17.8 ms: all inside their limits). FR-1860 built 2026-12-25 (`/privacy`, linked from join, setup and Help; every claim checked against the code, table in 018 validation). FR-1835 to FR-1837 now have tests. **Open:** 018 FR-1855 (code from Safari) waits for the real-iPhone trial (TG-1800); NFR-1802 can only be measured by hand with real Google |
| IMP-352 | Setup is two writes: if the session write fails after the circle is made, a retry says "already set up" and nobody is signed in (the owner path with the setup code still gets in; the first screen does not lead there) | P2 | built (001 FR-002: circle, first admin and session are one write; test takes the session table away and setup makes nothing) |
| IMP-357 | Small, server: a push endpoint can be re-owned by a member who knows it (`ON CONFLICT … SET member_id`); the summary's Telegram error has no time in front; a channel held back by the call budget uses up a retry; All activity shows a time change as an undo and a mark | P2 | built, all four (007 FR-601: moves only with the keys it has; 006 FR-509; 005 FR-409: a held resend is not an attempt, 4 alerts to 60 phones all arrive; 008 FR-711: one "Changed the time" line) |
| IMP-361 | Browser suite: CK-214 (Today moves to the next day at midnight) failed once in 181 while three reviews and the unit tests ran beside it, and passed on a quiet rerun: it waits on real minutes. Playwright's own Chromium is not installed on this computer, so the suite ran with `PW_CHANNEL=chrome` | P2 | built for CK-214 (the wait for Saturday was 60 s after a first minute that could itself take 65 s, so a late minute left no room: now 90 s and 130 s). Chromium is still not installed here: a download, left to the owner |
| IMP-363 | `npm run deploy` checks git only; it does not run typecheck or the tests first | P2 | built (`npm run gate`; `deploy` runs it after the git check and before the build; `deploy:test` is unchanged) |
| IMP-364 | Speak: "morning medicines were given" asked "When was it given?" once per medicine, then needed Save (owner, 2026-12-25). Now one confirmation: the names, one time (now), Given, and Pick a time for all (017 FR-1742, FR-1748, D-055) | P1 | done, on the test app (ccd74419) and Dad's app (fd849239) |

**Needs the owner.**

| ID | Question | P |
|---|---|---|
| IMP-351 | Undoing the removal of an as-needed dose skips the gap and daily-limit check (given 10:01, removed, another at 10:31, then the removal undone: two doses 30 minutes apart, no warning). Ask "Save anyway" as for a new dose, or refuse? **Owner 2026-12-24: warn with "Save anyway", as for a new dose.** Built (013 FR-1306, 004 FR-312: the server asks unless `confirmed`; the Undo notice shows the check and its button becomes "Save anyway"; CK-351). | P2 safety |
| IMP-353 | The server lets a dose that a reading completed have its time changed (the app hides the button): the dose says 9:10, the reading 10:00. Refuse it on the server? **Owner 2026-12-24: refuse it on the server.** Built (003 FR-216: `invalid_input` on `givenAt`, nothing changes). | P2 |
| IMP-354 | High-alert names (IMP-287 kept the list short): Humulin, Novolin, NovoMix, Mixtard, Fiasp, Ryzodeg, Actrapid, Insulatard, Admelog, Lyumjev, Semglee, Soliqua and Xultophy added as a Medicine are in Give all and get no check. Add them? **Owner 2026-12-24: keep the short list; nothing changes (IMP-287 stands).** Closed. | P1 |
| IMP-355 | Few words on screen: explanatory lines are still on History, All activity, Schedule, Today, the dose sheets, Readings, Add an item, Family and Invite. Which go? And DESIGN.md says choice rows are ink in one place and accent blue in another **Owner 2026-12-24: list every line with its screen first, the owner strikes the ones to go; choice rows are ink everywhere (DESIGN.md and the app).** Built 2026-12-25: choice rows are ink (DESIGN.md, `Choice.tsx`); the list is `sdd/product/screen-lines.md`, 214 lines numbered L1 to L214, nothing removed: **the owner strikes the ones to go.** The 7/30/90 toggles, reading picks and tick boxes are still blue when chosen (buttons, not choice rows). | P2 |
| IMP-356 | 018 FR-1836 says phones stay signed in after a new PIN; D-044 and the code sign them out. Which stands? **Owner 2026-12-24: D-044 stands, phones are signed out; correct 018 FR-1836.** Done 2026-12-25 (018 FR-1836 and its validation row; tests named for it). | P2 |
| IMP-359 | The main folder is on `agent-mcp-spike`, 103 commits behind, with old uncommitted spike work already snapshotted in afd4357. `main` is from 9 December; PRs #21 to #24 are open and overtaken; Dad's app runs `speak-companion`, which is not on `main`. One merge to `main`, close the old PRs, clear the old worktrees? **Owner 2026-12-24: one merge to `main`, close #21 to #24, clear the old worktrees (not `speak-dad`); each step confirmed with the owner when it is done.** Done 2026-12-25: `main` fast-forwarded to the release (15914e0) and is what both apps run; #21, #23, #24 closed (#22 counted as merged); 15 worktrees that were clean and fully on `main` removed. Kept, because they hold uncommitted files or commits not on `main`: the main folder (`agent-mcp-spike`), `senior_webapp-care-extras`, `senior_webapp-emergency`, `companion-test`, `speak`, `speak-live`, `speak-test`; and `speak-dad`, `review-dec24`, `release-dec25` (in use). Branches were not deleted. | P1 process |
| IMP-360 | For the Speak and Companion session: with a dead live socket, "Dad asked for help" does not appear on an open Today (HelpCard loads on open and on live news only; Today's own 60 s refresh does not include it) **Owner 2026-12-24: the Speak and Companion session fixes it.** Fixed (44f7a49: 019 FR-1933, FR-1934). | P1 |
| IMP-362 | 014: only `get_day` is built. `log_reading`, `mark_doses`, `undo_entry`, Dad's assistant and connect codes (FR-1406 to FR-1424) are spec only: 23 of 34 requirements have no test. Build next, or park? **Owner 2026-12-24: build `log_reading` and `undo_entry` next; `mark_doses`, Dad's assistant and connect codes stay parked.** Built 2026-12-25 (014 FR-1410, FR-1412, FR-1417, FR-1420, FR-1421, FR-1423, FR-1424, FR-1431; migration 0028; entries show "Omar via Claude"). Not tried from the real Claude app. | P1 |


## Work log

| Date | Who | Task | What happened |
|---|---|---|---|
| 2026-12-07 | improvements session | — | Tested the test app in a 390 px browser and through the API; read the code. Deployed the then-current `main` (b118623) to the test app and applied migration 0006 there so it matches the latest code. Created this tracker. |
| 2026-12-07 | improvements session | IMP-003 | Started. |
| 2026-12-07 | fork-2 (QA session) | IMP-011, IMP-033, IMP-041, IMP-042 | Built before this tracker existed. `body { overflow-wrap:anywhere }`; report and trends tables scroll in their own focusable box (Report.tsx `Table`, Chart.tsx); `formatValue` never returns "-0" (012 edge case + test); dark `--done` #267a50 (5.3:1) and empty PIN boxes `border-muted` (DESIGN.md log); `useLive` refreshes on `online` (003 FR-209). Gate green; first three deployed to the test app and re-audited: 0 overflow and 0 axe issues on 12 screens light and dark. Not yet deployed: the online refresh and focusable table box. |
| 2026-12-07 | improvements session | IMP-003 | Done, not committed. Spec 010 FR-902 (day count), new FR-910 (say when the range was cut at the chart start) and FR-911 (fits 390 px). `shortenedRange`/`daysInRange` in `src/shared/report.ts` with tests; `Report.tsx` keeps the requested start, shows the notice and the day count, wraps names and reasons. Gate green (258 tests). Deployed to the test app and checked at 390 px: "test's chart started on 7 December 2026, so this report covers 1 day, not 7 days", heading "· 1 day", sideways overflow 0 (was 1,266 px). That deploy built the whole working tree, so fork-2's online refresh and focusable table box are on the test app too. Not checked: print preview. |
| 2026-12-07 | improvements session | IMP-004 | Done, not committed. Spec 003 FR-207 rewritten; DESIGN.md neutral band (surface, ink, 2px ink rule, clock icon) + decision log. `band()` gets tone `neutral`: green only when a dose was given and none skipped. 5 wording cases tested; gate green (259 tests). Deployed to the test app; skipped my two due test doses and saw "Done so far · 4 skipped" with the clock icon and no green. Not checked: dark mode for the neutral band. |
| 2026-12-07 | improvements session | IMP-002 | Started. Plan: `PinInput` shows dots, with a "Show PIN" button; Join drops auto-submit so Continue is the one way on; e2e join flows click Continue; spec 001 new FR-025. |
| 2026-12-07 | fork-2 (QA session) | IMP-010 | Started. Plan: occurrence generation keeps a dose that already has a record, so an edit/stop after marking never orphans it (server-side, in `dosesOn` callers); spec 002/003. |
| 2026-12-07 | main session (testApp) | — | Tracker only, no code. Added the "Done and left" snapshot and order of work; new tasks IMP-044 to IMP-049 from the browser run; copied the code-review notes (files, lines, plans) into the detail sections for IMP-014, 022 to 026, 034 to 040; added "What already works". |
| 2026-12-07 | fork-2 (QA session) | IMP-010 | Built. New 002 FR-117 (+2 edge cases, validation row). `dosesOn` takes `recorded(at)` and keeps a recorded dose under the version that scheduled it; Today, History (summary + day log), report and export pass their records. `PUT /api/schedule/:id` refuses a Start-now edit that would drop an already-marked dose still ahead (`dose_marked_today`, names the time); Start tomorrow and adding times still work; stop keeps the record. Unit + 3 API tests. Not yet deployed. |
| 2026-12-07 | fork-2 (QA session) | IMP-025, IMP-014, IMP-040 (ticket), IMP-043 | Built. 006 FR-502 test goes to the group only (`deliver(..., telegramOnly)`) + API test. 007 FR-608: Sign out calls `turnOff()` first (Family.tsx; client-only, not unit-tested). 001 FR-017: join ticket HMAC covers invite token + PIN hash, so a PIN change voids outstanding tickets + API test. StopSheet uses `todayTimes`. Gate: 265 tests green. Not yet deployed (waiting for the improvements session to say its in-progress files are OK to ship). |
| 2026-12-07 | fork-2 (QA session) | IMP-009 | Built. New 001 FR-026. `lockout.ts` rewritten: each try is counted before the PIN check with one atomic UPSERT…RETURNING per counter (phone 5, network 20 with IPv6 per /64, circle 30, all per 15 min); racing past a limit locks; a correct PIN clears the phone and gives back the shared try. Existing FR-010 tests unchanged and green; 3 new API tests (parallel, IPv6 rotation, circle cap) + unit test for /64 keys. Note: the circle cap means someone with the link can block new joins for 15 minutes; rotating the link stops it. Not yet deployed. |
| 2026-12-07 | improvements session | IMP-002 | Built. `PinInput` shows "•" per digit and a "Show PIN" / "Hide PIN" button (`aria-pressed`); `onComplete` removed, so Join checks the PIN only on Continue; 001 FR-025; 7 e2e PIN steps now click Continue. Checked on a fresh local server at 390 px: boxes read "••••••", and "482916" after Show PIN. All 16 e2e green (PW_CHANNEL=chrome; the project's Playwright Chromium is not downloaded). |
| 2026-12-07 | improvements session | IMP-005 (part 1) | Built. 004 FR-311: Remove opens a sheet "Remove 350 mL at 9:20 PM?" with a red "Remove 350 mL" and Cancel; nothing is removed until confirmed. BP, urine and Other entries, Today and day pages. e2e CK-44 covers Cancel (entry stays) then confirm, with axe on the sheet. Left in IMP-005: Undo after removing, and Edit a reading (needs a server change). |
| 2026-12-07 | fork-2 (QA session) | IMP-009, 010, 011, 014, 025, 033, 040 (ticket), 041, 042, 043 | Deployed to the test app (version e3017a1f) from a clean copy of b118623 plus only these tasks' files, so the improvements session's in-progress Report/Today/PIN work was NOT shipped. Checked live at 390 px: Start-now edit after an early Given refused with "Today's 10:12 PM dose is already marked…"; after stop the Given stays on Today; wrong PIN counts down (4 tries left), right PIN works; 0 sideways overflow on 12 screens light and dark; axe clean apart from "partly covered by the tab bar" notes at the scroll position (not a real defect). Not checked live: Telegram (no bot token on test), sign-out push (needs a real phone with alerts on). Not committed. |
| 2026-12-07 | main session (testApp) | — | Tracker only, no code. Added the second tester's report (source Q): new tasks IMP-050 to IMP-060 (IMP-054 and IMP-058 need the owner's decision), a table mapping every point of that report to a task, and a note that Q and B disagree on text size and button height (IMP-027). Refreshed the Done and left snapshot from the Backlog as it stood (60 tasks). |
| 2026-12-07 | fork-2 (QA session) | IMP-009, 010, 011, 033, 041, 042, 043 | Marked done: built, gate green (269 tests), deployed to the test app and checked live (see the entry above). IMP-014 and IMP-025 stay in review: built and tested, but they need a real phone with alerts on and a Telegram bot to check live. IMP-040: the join-ticket part is done; the phone-clock part is left for whoever picks it up. Updated "Done and left". |
| 2026-12-07 | improvements session | deploy (test) | Deployed the combined working tree to the test app, version 68801a60. Before it: typecheck, lint, 269 unit/API tests and all 16 e2e green; no pending migrations. On the test app at 390 px: the Remove sheet ("Remove 2000 mL at 9:35 PM?") opens, and Cancel keeps all 5 entries. The live bundle has the new PIN, band, report and remove text. Not checked on the test app: the join screen itself (this browser is signed in, so /join goes to Today; covered by e2e and the local check). fork-2's IMP-009, 010, 014, 025, 040 and 043 shipped in the same deploy and still need their own checks there. Nothing committed; Dad's app untouched. |
| 2026-12-07 | fork-2 (QA session) | IMP-009, 010, 011, 041 | Re-checked on the combined test build 68801a60 at 390 px. Start-now edit after an early Given refused ("Today's 10:16 PM dose is already marked…"); after stop the Given stays on Today; wrong PIN shows "4 tries left" and the right PIN works; 0 sideways overflow on 12 screens light and dark. The only axe findings are target-size notes for buttons sitting under the sticky tab bar at the scroll position, the same as before and not a real defect. IMP-014 and IMP-025 still can't be checked live (need a real phone with alerts on, and a Telegram bot). |
| 2026-12-07 | improvements session | release matrix M1–M6 | Ran the owner's matrix on the test app with a second member "QA Race B" joined from `curl` (test PIN). M1 server pass (one record, 409 names who); M1 UI fail → IMP-061. M2 gap → IMP-062. M3 not run in a second-zone browser; known IMP-034, IMP-022. M4 pass (lock at 5 for 15 min, cookieless counted, no PIN in storage/URL/console, HttpOnly cookie); 14 wrong PINs used, under the circle cap; → IMP-064. M5 safe, no banner → IMP-063. M6 dose Undo pass; reading undo/edit still IMP-005. Results are in the matrix section. Test data left on the test app: item "ZZ Race pill" and member "QA Race B" (non-admins cannot remove members). |
| 2026-12-07 | improvements session | IMP-061, IMP-062 | Done, not committed. Gate green (271 unit/API, 16 e2e). Deployed to the test app, version 1ad0ce9c, announced to fork-2 first. Checked live: froze one tab's data, B marked the dose, A tapped Given → "Not saved: QA Race B already recorded this at 10:04 PM. Check with them before giving ZZ Race pill 10:00 PM again." With no reload and the update missed, the row corrected itself to "Given · QA Race B · 10:04 PM" within a minute (the safety refetch), and the warning stayed. Not checked: the midnight rollover live. |
| 2026-12-07 | fork-2 (QA session) | Release | Owner said ship everything. Full tree committed as fdeeb90 on `fix/test-app-qa-batch`, PR saadnaseem/senior_app#1 merged to `main` (4858db6). Gate on that tree: typecheck, lint, 271 unit/API tests, 16/16 e2e. Deployed `main`: test app b4edd270, **Dad's app (dads-care-chart) 94fd7a07**, no migrations pending on either. After deploy: both serve bundle index-B7usIfqK.js; Dad's app checked read-only (health 200, signed-out screen, bogus invite message, sw.js and manifest 200, axe 0 in light and dark, no page errors or 5xx); no sign-in on Dad's app, so his data was not touched. Test app checked signed-in: FR-117 refusal and kept record, PIN countdown, 12 screens light and dark with 0 overflow, axe only flags buttons under the sticky tab bar, 200% zoom OK, ~0.8 s per screen. |
| 2026-12-07 | improvements session | IMP-001, IMP-064 | Owner parked both: marked `to be decided` (new status). Options stay in the task details; no work until the owner brings them back. |
| 2026-12-07 | improvements session | IMP-005 (part 2) | Built on branch `imp-005-reading-undo-edit`. 004 FR-312: after Remove, the section says "Removed 350 mL at 9:20 PM." with Undo; Undo adds a copy (same values and time, recorded by the undoer), re-gives a BP/Other dose the removal had opened, refuses a second Undo (`measurement_restored`) and refuses if someone gave the dose meanwhile (`dose_taken`, names who). FR-313: Edit button on each entry opens its sheet filled in; Save replaces it in one batch (old kept removed, dose stays given with new numbers), log shows "Changed 121/81 to 131/82". Migration 0007 adds `replaces` (unique) and `replace_kind`. 008 FR-704 wording updated. Gate: 277 unit/API, 16 e2e (axe on undo notice and edit sheet). Not covered: export CSV still shows edits as removed + live rows (no "changed" label). |
| 2026-12-07 | improvements session | IMP-005 | Deployed to the test app (migration 0007 applied to the test DB). Checked at 390×844: Edit 77 mL opened filled in, saved as 88 mL; Remove → "Removed 88 mL at 10:32 PM." + Undo; Undo put it back (total 4487 → 4575 mL). Day log: added 77 (QA Race B) · changed 77 → 88 · removed 88 · put back 88. Not committed; Dad's app needs migration 0007 before this code ships there. |
| 2026-12-07 | improvements session | Release | Owner said push and deploy everything. IMP-005 merged to `main` as 7848aad via PR #2 (commit 4222f15). Test app 3a7d4b35; Dad's app 1ca01121 with migration 0007 applied to production. Read-only checks on both: home 200, same bundle (index-DIa4t42K.js) with Undo/Edit strings, new routes answer 401/415 without a session. Did not sign in to Dad's app. |
| 2026-12-07 | improvements session | Batches 1–4 | Owner asked to build batches 1–4. Built on branch `improvements-batches-1-4`: IMP-008, 007, 006 (subagent), 022, 023, 012, 024 retry (subagent), 050, 019, 056, 063, 027 (measured: text ≥ 18px everywhere at 390 px; only the Today "Turn them on" link was under 48px), 048, part of 049. Migrations 0008 (alert outcome) and 0009 (value range). Gate: 297 unit/API, 21 e2e (`PW_CHANNEL=chrome`). Not done: combined same-time alerts (IMP-024 second half); All activity shows a time change as undo + new mark (the day log folds it into one line); IMP-049 real-device checks. |
| 2026-12-07 | improvements session | Release | Batches 1–4 merged to `main` as 130adbc via PR #3. Test app a276936f (`npm run deploy:test`, migrations 0008, 0009); 19 live API checks and phone-size UI checks passed. Dad's app 828b898b, deployed by the owner from their terminal (the session's deploy was blocked by a permission check); migrations 0008 and 0009 applied. Read-only checks on Dad's app: home 200, same bundle as test (index-ISqiWVtp.js) with the new strings, new routes answer 401 without a session, no migrations pending. Did not sign in to Dad's app. |
| 2026-12-08 | improvements session | IMP-065 | Owner reported lag. Built on branch `perf-tap-speed`, new 003 FR-221. Today shows the dose the server returns at once and refreshes the rest in the background (Given, Skip, Undo, Change time, Snooze, End); overlapping refreshes keep only the newest. `notify` runs after the reply (`waitUntil`) and the hub skips the tab whose `X-Live-Id` made the write. Session and circle lookups run at once. `/assets/*` served `immutable`; Smart Placement on. Gate: typecheck, lint, 365 unit/API tests. e2e: blocked by IMP-066 (fails the same way on `main` at this hour). Checked on a fresh local server: one tap = one POST (17 ms) + one background GET, no echo reload; a second tab updated live after Undo. Deployed to the test app (6848cdc2): assets answer `max-age=31536000, immutable`. Not checked: a signed-in tap on the test app or a real phone; Dad's app untouched. |
| 2026-12-08 | improvements session | Release | Owner said merge and deploy without asking. IMP-065 merged to `main` as 05fd6bc via PR #7. Gate on merged `main`: typecheck, lint, 365 unit/API tests. e2e not run (IMP-066: needs daytime in Karachi). Dad's app 04bd8f65, no migrations pending. Read-only checks: home 200, health 200, same bundle as test (index-Dng7s3U5.js) with `X-Live-Id`, assets `immutable`, sw.js and manifest 200, `/api/today` 401 signed out, signed-out screen renders. Did not sign in to Dad's app. |
| 2026-12-08 | improvements session | IMP-067, IMP-066, IMP-016, IMP-054 | Owner: "build everything and ship, deploy" and "work on speed". Branch `speed-and-backlog`. IMP-067 (003 FR-222): web app no longer bundles zod (main JS 398 → 307 kB, gzip 120 → 94 kB); launch on Today asks for Today alongside /api/me (checked: both start together, no duplicate); Today, History, Schedule and Family draw their last answer from memory at once (≤ 5 min, cleared by any save; reads from before a save are not shared or kept) and refresh; one read in flight is shared; /api/today and the alert sweep load in one round of queries, items once. IMP-066: e2e picks Dad's zone per run. IMP-016: All activity filters (008 FR-722). IMP-054 option A (004 FR-334): far-from-usual BP asks "Check the numbers" once, never advises. Gate: 373 unit/API, e2e 36/36. Left as is: IMP-029 and IMP-058 depart from DESIGN.md (owner's call); IMP-031 and IMP-052 wording need the owner; IMP-001, IMP-064 parked. |
| 2026-12-08 | improvements session | Release | Owner said build, ship and deploy without asking. PR #9 merged to `main` as c2444d2. Gate on merged `main`: typecheck, 373 unit/API tests (e2e 36/36 on the branch). Test app 22344e3b, Dad's app f5d90c17, no migrations pending on either. Read-only checks on Dad's app: home and health 200, bundle index-BK3Yd2yO.js (94 kB br, no zod, `immutable`), sw.js and manifest 200, `/api/today` and `/api/history/activity` 401 signed out. Did not sign in to Dad's app. |
| 2026-12-08 | improvements session | review R1 | Audited the Dec 8 daily test (R1) against the code and specs. Kept: past-time new items (→ IMP-068; confirmed the hint reads `Date.now()` in `ItemForm.tsx` `StartsTomorrow`), schedule changes in All activity (→ IMP-070), dose counts (→ IMP-071; History uses `total`, Trends `due`), polish (→ IMP-072; `App.tsx` draws an empty screen while booting, `ItemForm.tsx` heading says "Add an item" until the item loads). Changed: "members can edit the schedule and see Invite" is by design (001 summary, FR-022, FR-036), so the fix is wording (→ IMP-069); making schedule edits admin-only would be a new rule for the owner. Not taken: a built-in glucose type, since the Blood sugar shortcut (012 FR-1112) already gives mg/dL, 20–600, schedule, Trends, History and the report; a separate type stays with IMP-031. Not code: alerts off (Telegram has no bot on the test app; IMP-025), and test data left in the circle (clean up on the test app). Still unretested by R1: identity and PIN (IMP-001 parked, IMP-002 done). |
| 2026-12-08 | improvements session | IMP-068 to IMP-072 | Owner: build and ship, keep going until done, permission to deploy. On branch `review-2026-12-08-plan`. IMP-068 (002 FR-132): new item with a passed time asks "Also count today's … dose?"; Yes starts the first version at Dad's midnight so it shows overdue; the hint uses the server clock. IMP-069: Family roles text says everyone can change the schedule and share the link. IMP-070 (008 FR-724): All activity has schedule changes (add / edit with before → after / stop) with a Schedule changes filter; Recent changes and All activity share `src/worker/lib/changes.ts`. IMP-071 (008 FR-723): `doseCounts`/`doseLine` for History and Trends ("2 of 4 given · 9 still open"). IMP-072 (003 FR-223, 002 FR-133): "Loading…" while starting; edit page says Loading, never "Add an item"; Today header shows Dad's time and place. Gate: 378 unit/API, e2e 36/36. |
| 2026-12-08 | improvements session | Release | PR #11 merged to `main` as cb97c41. Gate on merged `main`: typecheck, 378 unit/API tests (e2e 36/36 on the branch). Test app 915571d0, Dad's app a1c9cf3f, no migrations pending. Read-only checks on Dad's app: home and health 200, same bundle as test (index-CMP2UzBJ.js, `immutable`) with "still open", ItemForm chunk with "count it today", sw.js and manifest 200, `/api/today` and `/api/history/activity?what=schedule` 401 signed out. Did not sign in to Dad's app. |
| 2026-12-08 | improvements session | IMP-073 | Owner chose: keep the app's own files on the phone, and load the less-used tabs on demand. Service worker (D-023) keeps /index.html and hashed /assets/* in `app-files-v1`, page network-first with the kept copy after 3 s or on failure, never /api/; old built files dropped when a new page arrives. History, Schedule, Family and Day are their own files, fetched in the background once signed in; a direct open starts that tab's file and data alongside "who am I" (`startRoute`). Main JS 307 → 282 kB (gzip 94 → 89 kB). Found and fixed a real race: if the launch request for Today answered between Today's first draw and its effect, Today skipped its fetch and stayed on "Loading…"; it now shows that answer. e2e: CK-206 (opens with no signal, nothing from /api/ kept); tests that fake server answers turn the worker off (Playwright guidance); CK-44 waits for its own sheet to close before axe. Gate 378, e2e 37/37. |
| 2026-12-08 | improvements session | Release | PR #13 merged to `main` as 9f9b65c. Gate on merged `main`: typecheck, 378 unit/API tests (e2e 37/37 twice on the branch). Test app 59ea559d, Dad's app 724de752, no migrations pending. Read-only checks on Dad's app: home and health 200, main bundle index-Wh0bxw2e.js (282 kB) and History chunk 200, sw.js has `app-files-v1` and is served `no-cache`, `/api/today` 401 signed out. Did not sign in to Dad's app. |
| 2026-12-09 | improvements session | review D9 (IMP-074 to IMP-091) | Owner: audit, build, test extensively, deploy (permission given). Branch `review-2026-12-09`. Audit above. Built IMP-074 (blocker: Stop sheet reads today's records first; a given dose is "already given, stays on today's list"; none left → "Today's doses are done. This item won't appear from tomorrow."; a passed unmarked dose "stays until someone marks it"), 075, 076, 077, 078, 079, 080, 081, 082, 083, 084, 086, 087, 088, 089, 090. Specs: 001 FR-055, 002 FR-134/135, 003 FR-253–255 and FR-251, 004 FR-335 and FR-332, 007 FR-613, 008 FR-731 and FR-723, 009 FR-841, 010 FR-931, 012 FR-1113; DESIGN.md log. Gate: typecheck, lint, 389 unit/API tests; e2e 44/44 (new review.spec.ts, 7 tests). |
| 2026-12-09 | improvements session | Release | Commit 8992ef2 on `review-2026-12-09`, PR #15 open (the session's merge was blocked by a permission check; the owner merges). Test app 064c0a09, Dad's app ddab5100, both deployed from 8992ef2 with no migrations pending. Read-only checks on both: health 200, same bundle index-Gq8QaBfp.js (`immutable`) with "Log a reading"; ItemForm chunk has the new Stop wording; report CSS has `.report-table`; sw.js and manifest 200; `/api/today` and `/api/history/activity` 401 signed out; a made-up invite link shows "This link no longer works". Not checked: signed-in screens on either app (the browser is not signed in, and no PIN was entered on a hosted app); these were covered by e2e 44/44 locally. Until PR #15 is merged, `main` lags what both apps run. |
| 2026-12-09 | improvements session | Release | Owner: "deploy commit". Redeployed the branch tip bd209cf (tracker-only change over 8992ef2): test app d8b7b624, Dad's app 8ac6cda8, no migrations pending. Both serve index-Gq8QaBfp.js with "Log a reading"; health 200, `/api/today` 401 signed out. PR #15 still open. |
| 2026-12-10 | improvements session | IMP-091, IMP-110 to IMP-124 | Owner: "Keep building and keep deploying. Complete everything in the improvement list." Branch `backlog-dec10` (stacked on `kind-color`, PR #21). Built every open task that needs no decision, plus the independent review's smaller notes as IMP-111 to IMP-124 (IMP-123 needs the owner). Specs: 001 FR-029/030, 002 FR-138, 003 FR-265–268, 005 FR-413, 007 FR-614, 008 FR-723 wording and FR-725. Gate: typecheck, lint, 411 unit/API tests; e2e 57/57 (new backlog.spec.ts; join flows click Not now; older tests use the Log a reading row; two axe scans now run at the bottom of the page, the IMP-085 tab-bar artifact). Not built: IMP-001 (parked, same as review finding 4), IMP-031, IMP-058, IMP-123 (owner decisions), IMP-029 two-column (departs from DESIGN.md), IMP-014, IMP-025, IMP-049 (need a real phone with alerts on, a Telegram bot, a printer). Review note "undo of past days" is already covered: undoing someone else's entry or one older than 5 minutes asks first (FR-258). CK-40 failed once on a slow /api/today and passed on rerun. |
| 2026-12-10 | improvements session | Release | Owner: "keep deploying". Test app cce7a678, Dad's app 522b2d4f from branch `backlog-dec10` (PR #22, on top of #21); no migrations. Read-only checks on both: home 200 with the CSP (`frame-ancestors 'none'`), health 200, same bundle (index-DZ2ViMXD.js) with the Welcome, search and last-alert text, `/api/today` and `/api/history/activity?q=` 401 signed out. Did not sign in to either app. |
| 2026-12-10 | improvements session | IMP-001 | Owner picked who-did-it first and chose option B (claim once). Branch `claim-once` (on `backlog-dec10`). Specs: D-028; 001 FR-007 amended, FR-056 to FR-061. Migration 0013 (`member_phone`, `join_request`). New `cc_phone` cookie (path /api, 400 days) replaces `cc_device` for the PIN lockout. Gate: typecheck, lint, 427 unit/API tests (new claim.test.ts); e2e 59/59 (new claim.spec.ts: ask, Let in, sign in by itself; decline). Existing tests that joined a second phone as an existing name now go through Let in. |
| 2026-12-10 | improvements session | Release | Owner: "Yes, deploy". Claim-once (PR #23, branch `claim-once`, commit 8289d43): test app 8be66fa9, Dad's app 9eea72e2; migration 0013 applied on both. Read-only checks on both: health 200, same bundle index-DfKCgqAp.js with "Ask an admin to let me in", CSP present, `/api/members/requests` and `/api/today` 401 signed out, a made-up invite on `/api/invite/request/check` gives invite_invalid. Did not sign in to either app. Phones already signed in are recorded on their next open (FR-061); anyone signed out needs one Let in from an admin. |
| 2026-12-10 | main session (testApp) | — | Tracker only, no code. Recorded two releases the forked sessions reported and this file did not have: PR #1 (first batch, both apps, 2026-12-07) and PR #6 calm blue colours (merged 2026-12-08, f512467, live on Dad's app as a43bce7e). New task IMP-125: clear the leftover ZZ/QA test data and QA members from the test app (test app only; Dad's app has none). Edited on branch `claim-once`, not committed. |
| 2026-12-10 | main session (testApp) | IMP-126 to IMP-145 | Tracker only, no code. Read the independent audit of 2026-12-10 and checked each point against commit 08d3f07 (live on both apps). Added 20 tasks: P0 IMP-126 to IMP-129, P1 IMP-130 to IMP-137, P2 IMP-138 to IMP-145; six need the owner (IMP-127 colour, IMP-133, IMP-134, IMP-135, IMP-140, IMP-141 band). H-1 (PIN bypass) is not a bypass: every try is counted on network and circle counters; the remaining gap is IMP-132. The text and button sizes the audit reports do not match the code (IMP-145). |
| 2026-12-10 | improvements session (timer) | Audit batch (D-029, 002 FR-139, FR-142; 003 FR-218, FR-254, FR-263; 009 FR-803) | Found uncommitted on `claim-once` from a session that stopped at 00:31 with no Work log line; specs and validation already marked done. Moved it to branch `audit-dec10`. Gate: typecheck, lint, 437 unit/API tests (new moved-dose.test.ts, audit-2026-12-10.test.ts); e2e 59/59 after fixing a strict-mode locator in frame.spec.ts (the Today list and "Nothing logged yet." both matched). Not deployed yet. |
| 2026-12-10 | improvements session (timer) | IMP-126, IMP-127 | Spec: 003 FR-269 (new), FR-207 amended. `band` names last night's open doses "… last night", keeps them out of today's overdue count (headline only when nothing of today's is overdue, else a "From last night:" line, `Band.lastNight`); green/neutral sentences now "All given today", "8 of 10 given · 2 skipped", "No doses given today · 13 skipped". Colour of a skipped-only day unchanged (owner's decision). Gate: typecheck, lint, 440 tests (new audit-band.test.ts); e2e 59/59. Not checked on the test app yet. |
| 2026-12-10 | improvements session (timer) | IMP-128 | Spec: 003 FR-204 amended (reason required in the app; the server still accepts none from older phones, the report already says "No reason given"). SkipSheet (Today and the day page): field "Reason", "Skip this dose" disabled with "Pick or type a reason to skip." until a chip or text; the reason is trimmed. The plan's "Other" chip was not added: the text field is always there. Gate: typecheck, lint, 440 tests; e2e 59/59 (today.spec checks disabled → enabled; review.spec now picks a reason). Not checked on the test app yet. |
| 2026-12-10 | improvements session (timer) | IMP-137 | Spec: 001 FR-062. `public/_headers` adds HSTS (1 year, subdomains), Permissions-Policy (camera, microphone, geolocation, payment off), COOP and CORP same-origin. `connect-src … wss:` kept: dropping it needs the live socket checked on an older iPhone first. The http:// 500 on workers.dev not looked at. Gate green; e2e 59/59 (CK-030 checks the four headers). |
| 2026-12-10 | improvements session (timer) | IMP-131 | Spec: 007 FR-615. `isPushService` in `src/shared/schemas.ts`: fcm.googleapis.com, updates.push.services.mozilla.com, web.push.apple.com / *.push.apple.com, *.notify.windows.com, https, default port, no user info. Subscribe refuses others (400); unsubscribe has its own body and still takes any endpoint. Not added: the check before sending, because the stored hosts on Dad's app were not looked at (a read-only D1 query was not permitted in this session); a phone on an unexpected host would silently lose alerts. Owner: run the host count, then the send-time check can go in. API tests now use fcm.googleapis.com endpoints. Gate: 442 tests (new push-allow.test.ts). |
| 2026-12-10 | improvements session (timer) | Release (test app only) | Branch `audit-dec10` (437acf6 to the IMP-131 commit, on top of `claim-once`; not pushed, no PR): test app 6430e5ff (audit batch, IMP-126, 127, 128, 137), then 4a4dd9ae (adds IMP-131); no migrations. Read-only checks: home 200 with HSTS, Permissions-Policy, COOP, CORP and the CSP; bundle index-CgREM7R9.js has "No doses given", "last night" and "Pick or type a reason to skip"; `/api/today` and `/api/alerts/push/subscribe` 401 signed out. Did not sign in, so the screens were not looked at on the test app at phone size (e2e covers them locally). Dad's app not deployed: waiting for the owner. |
| 2026-12-10 | improvements session (timer) | Release | Owner: "Yes, deploy". Branch `audit-dec10` (567820b): Dad's app 6200fb08; no migrations. Read-only checks: home 200 with HSTS, Permissions-Policy, COOP, CORP; same bundle as the test app (index-CgREM7R9.js) with "No doses given", "last night", "Pick or type a reason to skip"; `/api/today` and `/api/alerts/push/subscribe` 401 signed out. Did not sign in. Branch not pushed, no PR yet. |
| 2026-12-11 | improvements session | Release | Owner: "commit and deploy". Branch `review-dec10` (1a43a95, IMP-146 to IMP-157): test app 5ceb2dfe, then Dad's app 1aa9ea92; no migrations. Read-only checks on both: home 200 with HSTS (test app also Permissions-Policy, COOP, CORP); same bundle index-BOY4U5YY.js with "Blood sugar", "Turn on alerts" and data-autofocus; `/api/today` and `/api/schedule` 401 signed out. Did not sign in, so the screens were not looked at on either app at phone size (e2e covers them locally). Branch not pushed, no PR. |
| 2026-12-11 | review-dec10 session | IMP-143, IMP-146 to IMP-157 | Audited the pasted independent analysis (`IA`) and daily review (`D10`) against the code (table under IMP-146). Branch `review-dec10` from `audit-dec10`. Built the confirmed fixes; spec rows first (001 FR-063, FR-064; 002 FR-143 to FR-145; 003 FR-270 to FR-272 and notes on FR-219, FR-258, FR-263; 004 FR-341; 008 FR-732; 009 FR-842; 010 FR-932 to FR-934). Gate: typecheck, lint, 457 unit/API tests; e2e 68/68 with installed Chrome (new dec10-today.spec.ts and review-dec10.spec.ts; old Stop, alerts-link and bad-link assertions updated). Not committed, not deployed; not checked on the test app at phone size. `~/.npmrc` was removed by the helper running `nvm use --delete-prefix`; the owner should restore it. Decisions for the owner: IMP-158 (band colours), IMP-159 (Larger default), IMP-160 (Loading word), IMP-161 (set-up with nobody alertable), and IMP-144's list. |
| 2026-12-11 | review-dec11 session | IMP-129, 130, 132, 136, 138, 139, 141, 142, 145, 160, 161, 162 | Owner: "build the first group". Spec rows first (001 FR-065 to FR-067; 002 FR-146; 003 FR-273, FR-274, NFR-214; 004 FR-342; 007 FR-616; 009 FR-843; 010 FR-935) and DESIGN.md's Loading line. Gate: typecheck, lint, 473 unit/API tests; e2e 73/73 with installed Chrome (new review-dec11.spec.ts, which also re-measures for IMP-145). No migrations. |
| 2026-12-11 | review-dec11 session | Release | Owner: "Deploy and test the deployment." Branch `review-dec10` (6747753): test app fc0525a1, then Dad's app 23948110; no migrations. Checks on both, not signed in: home 200; a POST with another site's Origin is 403 wrong_origin, the app's own Origin and no Origin reach the route; `/api/live` from another Origin 403; `/api/today` 401; same bundle index-rsI90XlI.js with the insulin check, the joining-paused words and "Time on"; on the test app the Alerts, Changes and Trends chunks hold "Alerts on", "Schedule changes" and the median. IMP-125 not done: the test app still has 3 QA members and 11 ZZ/QA items; clearing them needs an admin signed in there (or the owner's go-ahead for database edits). Branch not pushed, no PR. |
| 2026-12-11 | review-dec11 session | IMP-125 | Owner: "Yes, clear it". Test app database only (`wrangler d1 execute --remote --env test`), copying what the app does: stop versions and stopped_at for 13 ZZ/QA/HTML/formula items; measurement and custom_entry removed_at/removed_by (saad) for the QA members' 10 readings and 4 entries; removed_at for QA Tester, QA Bot 🤖, QA Race B and revoked_at on their 16 sessions. After: members saad; items Paracetamol, telenol; no live readings; app health ok. Dad's app not touched. |
| 2026-12-11 | review-dec11 session | IMP-163, IMP-164, IMP-165 | Owner: "Use GStack to look over the code … Don't stop till it is deployed." gstack /review of `review-dec10` against main: 9 specialists (testing, maintainability, security, performance, data migration, API contract, design, simplification, state machines) and the Claude adversarial pass; Codex skipped (its binary is missing). Fixed (spec first, 001 FR-068 and an FR-062 line): family-wide PIN counters, admin notice once, new link or PIN clears the pause, offline page headers, Welcome skeleton, insulin warning style, report query. Gate: typecheck, lint, 480 tests; e2e 73 passed. Commit de5f876: test app ca537303, then Dad's app a1a71c2c; no migrations. Checks on both, signed out: home 200 with CSP and HSTS; same bundle index-DsH62U5V.js; bad link invite_invalid; another Origin 403; /api/today 401. Test app in a browser: the page kept for offline now carries the CSP. Not checked signed in (no sign-in on either app). Open decisions in IMP-165. |
| 2026-12-13 | T13b session | IMP-186–188, 194, 198–224 | owner's UI requests (lean Today, Log a reading on top, readings on earlier days, kind colour edges, "+ Add new" reading) and the second test pass (code review, live QA on the test app) built as IMP-198 to IMP-224; IMP-186, 187, 188, 194 built from T13. Gate green (typecheck, lint, 542 unit/API tests), e2e 84/84 (Chrome, phone viewport). Deployed to the test app: 27e88b9d, then 1a618e69 (FR-346), then be4d9753 (live QA P1s). Not on Dad's app; nothing committed. IMP-225 to IMP-236 logged as todo; IMP-226 needs a decision. |
| 2026-12-13 | test-dec13 session | IMP-166 to IMP-197 | Owner: "do a comprehensive testing of the app, edge cases … build them / test it", then "Yes, finish it". Tested the test app at 375 px and a fresh local build (about 40 bad-input API calls, Largest text, dark), plus three code-review agents. Built IMP-166 to IMP-182, 184, 185 (spec rows first: 003 FR-278 to FR-281; 004 FR-344; 006 FR-510; 008 FR-733; 010 FR-936; 013 FR-1310; DESIGN.md Row line). IMP-183 was built, broke 005 FR-408, and was taken out: needs the owner's decision. IMP-186 to IMP-197 are listed, not built. IMP-181 moves a message into view only for the result of a tap on Today and a History day (`reveal`), never on page load. join.spec.ts scans Today at the bottom (IMP-085 artifact). Checked on a copy of the tree, because another session (readings on an earlier day, 004 FR-343) was changing the same files: so the numbers include that session's work as it stood at 23:36. Gate: typecheck, lint, 542 unit/API tests. e2e with installed Chrome: 84/84, twice; one run between them failed dec13.spec.ts CK-277b (reduced-motion swipe) once, so that test is flaky. Seen in screenshots from the e2e run: reading rows at Largest on 390 px, names on Schedule and Today at 375 px, stacked report dates. Not checked by eye: the Disconnect sheet, the new band wording, the primary button in dark. Not committed. This session deployed nothing; the T13b session's test-app deploys (above) were made from the same working tree, so they carry these changes. Not on Dad's app. The test app still has the member "QA Claude" (IMP-197). |
| 2026-12-14 | T13b session | FR-263 | Owner: "No one be alerted banner. Don't show in today tab, it's becoming crowded. Deploy and commit". Spec first (003 FR-263 superseded, FR-282 wording); Today no longer shows "Nobody will be alerted"; Alerts still says it (FR-612) and "Alerts are off on this phone" stays after the doses. CK-263 now checks the card is absent. Gate green (542), e2e 84/84 (one CK-277b swipe flake on the first run, passed twice after). Test app 999b1d99-3711-499e-97ce-878e62fed3a4. Dad's app not deployed. |
| 2026-12-14 | T13b session | IMP-198–224, FR-263, FR-346 | Owner: "Deploy to Dad's app". Commit 4973b09 deployed with `npm run deploy`: no migrations to apply (0014, 0015 already on Dad's database), version 9bfbc3a6-1ee0-4394-8c92-1e4fb422cf82. Live check: the page serves index-eGhxK6Kk.js, which has "+ Add new" and no "Nobody will be alerted" card on Today; /readings/new 200. |
| 2026-12-14 | T13b session | FR-207, FR-251, FR-259, FR-261, FR-283, FR-413 | Owner: "instead of showing a red banner … the entry which is overdue can be red", "remove the banner of Nothing due yet", "remove yesterday from the today tab", "the rows of entries, change the colors so easy to differentiate or know a new entry … the layout should be intuitive". Spec and DESIGN.md first. Today: no red band and no "Nothing due yet" band; overdue / not-marked cards tinted red with a solid red chip, due now amber, later pale blue, done white; yesterday's never-marked doses off Today (History has them; last night's still-ringing doses stay); every entry (Today, History day, readings, as-needed, Schedule) is its own card with a gap. Last-alert text and Help say "stays on the chart". e2e: axe scans now wait for the page and scroll to the bottom first (the sticky tab bar covered mid-page buttons); CK-277b waits for the page. Gate green (542), e2e 86/86; checked at 390 px light and dark locally. Test app a8ad4196-7e78-4a33-bcf7-585c327337b3. Dad's app not deployed. |
| 2026-12-23 | T13b session | FR-207, FR-251, FR-259, FR-283, FR-413 | Owner: "Deploy to Dad's app". Commit 8fef6c8 deployed from a clean worktree (the main folder was on agent-mcp-spike with unfinished changes, not shipped): no migrations to apply, version 9043e731-f15e-4ed8-afde-4ad1066fca74, live bundle index-DZ8rmMOk.js identical to the test app's. Typecheck and 542 unit/API tests rerun there. Note: `npm ci` on 8fef6c8 needs `--legacy-peer-deps` (@types/node lock mismatch). |
| 2026-12-23 | review-dec23 session | IMP-237 to IMP-294 | Tracker only, no code. Owner: "do an independent review … provide your recommendations", then pasted the nightly reviews of Dec 13 to 22 to audit. Gate on this tree: typecheck, lint, 544 unit/API tests green (e2e not run). Three read-only code reviews; the test app at 390, 320 and 195 px with gstack's browser (signed in with the test PIN as a new member "Review Dec23"; one as-needed dose given and removed; the member is still there, IMP-283). Confirmed by reading the code: IMP-237 (claim with no `pending`), IMP-252 (time sheet uses the dose's date), IMP-265 (reproduced at 195 px), IMP-266, IMP-271, IMP-273. Not confirmed by running: the other server findings (read from the code by the reviewer, no test written yet), CPU cost of the sweep, the 8 to 10 s first open. Nothing deployed, nothing committed. |
| 2026-12-23 | care-extras session | IMP-295 | Owner: "Yes, move it" (only Emergency info, onto `build-dec23`, with a PR). Branch `emergency-info` from d995433. The as-needed build on `care-extras` is dropped: 013 on this branch covers it and more. Renumbered: spec 015, D-041 (D-037 to D-040 are in uncommitted work), migration 0021 (0019 and 0020 are on other branches), FR-1501 to FR-1510. Read-only count on Dad's database: no emergency info saved, no as-needed item from the old build, so nothing was lost. Nothing deployed. |
| 2026-12-24 | improvements session (PR #24 review) | IMP-296, IMP-297 | Same fix as PR #24 (765c79b), adapted to IMP-285's `editMoves`: a move holds while later versions keep the time; a time a marked dose moved on from is a new dose if added again; the Start now question drops "There is no second dose today" when a dose is also added. Its pairing of passed times was already right here. Five tests added in moved-dose.test.ts; four failed before the fix. On top of PR #25: typecheck, lint, 677 tests, e2e 111/111. An earlier e2e run stopped at CK-209 (193 ms against 150) with the Mac overloaded; 51 to 106 ms later. IMP-297 recorded, not fixed. Nothing deployed. |
| 2026-12-24 | build coordinator + five sessions | IMP-237 to IMP-297 | Owner: "divide it into different tasks with different sessions and continue building till you have the final product". Built in parallel on `claude/dec23-*` branches, merged into `build-dec23` with Emergency info (IMP-295) and IMP-296. An independent review of the merge found four faults, all fixed with tests: a schedule shift could take tonight's dose off the list (D-042), a moved dose refused its true given time, a snooze over about 130 min late never rang, an old page's "Start now" became tomorrow. IMP-297 fixed too. IMP-183 brought over from `agent-mcp-spike` as FR-415. `build-dec23`: 776 unit/API tests; all 156 browser tests pass, one (CK-1505) after fixing a timing fault in the test, rerun three times on its own. `test-app-dec23` (the same plus the assistant connector): 818 unit/API tests, run again after the deploy; all 157 browser tests. Deployed to the test app: f9768922, migrations 0016 to 0021. Not checked: signed-in screens on the test app itself, real phones, Telegram, a screen reader, CPU per sweep. Test-app leftovers (IMP-283): members QA Claude, QA Bot Dec13, Review Dec23, Review Dec23 b; items QA Bot item 1, 2, 4 and PRN. The main checkout holds other sessions' uncommitted work (Google sign-in 015, specs 016, IMP-298 to 306 and its own IMP-252 and 237), not merged here; its IMP-296 and 297 are different tasks from the ones above. Dad's app not deployed. |
| 2026-12-24 | build coordinator | IMP-237 to IMP-297, D-044 to D-047 | Owner's answers built (new PIN signs out the other phones, open doses show the edited text, stopping never changes the past, yesterday's never-marked doses off Today) and "deploy on dad's app too". Commit 55dccc0 pushed and deployed with `npm run deploy`: version b798bee3-aa1e-4aaa-9a8a-c384c2eb2de8, migrations 0016, 0017, 0018, 0019, 0021 applied; database bookmark before it 0000005b-0000004a-0000514b-d8a6b1580e801aad496f49c9aca0456b. Before: 789 unit/API tests and every browser test (two tests were wrong, fixed and rerun: CK-259b, CK-1505). After: 789 again, counts of members, doses, readings and versions unchanged, alerts sweep running, signed-out page at 390/320/195 px. Not checked: signed-in screens on the live app, real phones. Test app: 4 QA members and 4 QA items removed; it runs the Speak session's build, which is to carry these changes in its next deploy. |
| 2026-12-24 | speak + companion session | IMP-309, IMP-321 to IMP-323 | Owner: "build it and also deploy on dad's app" (Speak, 017) and "do your own test and then deploy directly into Dad's app" (Companion, 019, English and Urdu). Built on c7efb8f, migrations 0022 and 0026. Both arrive off; an admin turns them on in Family. Real-model check 28 of 28 after two fixes (a number wrong in Urdu; "on their way"). Left: Dad's own locked-down phone, memory, a pilot on a real phone, Google billing on the key's project. Sheet text cut to the minimum at the owner's word. |
| 2026-12-24 | review-dec24 session | IMP-330 to IMP-363 | Owner: "independent reviewer … go over the code, run extensive unit tests … run it live … to-do items for which you don't need my decision, work on them". The main folder was on `agent-mcp-spike`, 103 commits behind; reviewed `speak-companion` (e146914) in a new worktree, branch `review-dec24`. Found on arrival: `npm test` red on a clean checkout (IMP-330), tests reading the developer's secrets (IMP-331), lint red in the main folder (IMP-358). Three read-only reviews (server, shared rules, web), a local run on a new database at 375 and 320 px, light and dark. Built IMP-330 to 334, 336 to 350, 358, spec rows first (001 FR-017, FR-028, FR-067; 002 FR-110; 003 FR-209, FR-218, FR-284, FR-287, NFR-206; 004 FR-340; 008 FR-722; 012 FR-1115 new; 013 FR-1312; 015 FR-1507). CK-206 now checks that the app opens by itself when the signal is back. Also set right 17 tracker rows that said todo for work built on Dec 23 and 24 (IMP-189 to 236). Gate green: typecheck, lint, 1,134 unit and API tests (was 1,109), browser suite 181 of 181 with installed Chrome. **Not done:** not committed, not on the test app or Dad's app, no real phone; Speak and Companion were not reviewed (their session has uncommitted work in `speak-dad`); IMP-335, 352, 357, 361, 363 are left; IMP-351, 353 to 356, 359, 360, 362 wait on the owner. |
| 2026-12-24 | review-dec24 session | IMP-335, 352, 357, 361, 363 | Owner: "Commit the fixes" then "Build the 5 left … commit, no push". First commit 2c488b7 (IMP-330 to 350, 358). Then built: IMP-363 (`npm run gate` inside `npm run deploy`), IMP-352 (setup is one write), IMP-357 (push endpoint needs its keys to move; summary error has its time; a held resend is not an attempt; All activity folds a time change), IMP-361 (CK-214 given room), IMP-335 (tests named or added for 11 ids; benchmark run and inside its limits). Spec notes first: 001 FR-002, 005 FR-409, 006 FR-509, 007 FR-601, 008 FR-711. Gate green: typecheck, lint, 1,141 unit and API tests; browser suite result in the commit message. **Not done:** not pushed, not on the test app or Dad's app, no real phone; 018 FR-1855 and FR-1860 are not built; Playwright's Chromium not installed; IMP-351, 353 to 356, 359, 360, 362 wait on the owner. |
| 2026-12-24 | speak + companion session | IMP-360 (from the review-dec24 session) | Fixed, not deployed. 019 FR-1933 and FR-1934 amended; Dad's screen had the same gap for "is on it" and asks every 15 s while waiting; `HelpCard.tsx` also asks every minute while visible, and an older reply cannot bring back an answered call. CK-1901 opens a second Today whose live socket is dead: fails without the fix, passes with it |
| 2026-12-24 | review-dec24 session | IMP-351, 353 to 356, 359, 360, 362 | Owner answered the eight open questions one at a time (answers on each row). Second commit a0ca2ad. **Not done:** none of the answers is built yet; this tracker change is not committed; nothing pushed or deployed. |
| 2026-12-24 | review-dec24 session | IMP-351, IMP-353 | Owner: "Build the two safety fixes … with tests; commit, no push". Spec notes first (003 FR-216, 004 FR-312, 013 FR-1306), then the server and the Undo notice. Typecheck, lint and 1,144 unit and API tests green; the new browser test CK-351 passed. **Browser suite not clean:** two full runs while other sessions were building (load average over 20) each stopped on one different test that this change does not touch (CK-265 word wrapping, then CK-613 tab icon height), 155 and 99 passed; both passed in the two runs before this change. To be run again on a quiet machine. IMP-360 was sent to the Speak and Companion session. **Not done:** not pushed or deployed; IMP-355, 356, 359, 362 answered but not built. |
| 2026-12-25 | release-dec25 session (lead) | IMP-144, 193, 195, 233, 301 to 304, 316, 335, 351, 353, 355, 356, 359, 360, 362 | Owner: "see the to-do list and build everything for which you don't need my decision … You have approval, please deploy." Branch `release-dec25` = `review-dec24` (e38b598: IMP-351, IMP-353) + `speak-companion` (44f7a49: IMP-360), both sessions asked to commit and not deploy, + five builders on their own branches: assistant `log_reading` and `undo_entry` (014, migration 0028); medicine list (010 FR-938 to FR-940; IMP-316 was already built); own urine amounts, BP morning and evening (010 FR-941), Note pick (migration 0029); `/privacy` (018 FR-1860) and FR-1836 corrected; choice rows ink, Urdu and Arabic names isolated, Give all rows, chart width, and `sdd/product/screen-lines.md` (214 lines for the owner to strike). The market-research and future-plan sections, never committed in the main folder, were carried into this file. Merged gate: typecheck, lint, 1,351 unit and API tests; browser suite 190 of 190 (Chrome, phone size). Commit 47170f1 pushed. Test app 2ecdfaa8-3f5c-4031-a037-865666c4e353, then Dad's app with `npm run deploy`: version aec55918-1f8e-414b-8854-fa7d641930d8, migrations 0028 and 0029 applied (a table and nullable columns only), database bookmark before it 0000005d-000003b4-0000514c-557e9b095e6dc6f2fe0732b9bc236896. After, on both, signed out: home and `/privacy` 200 at 390 px with no sideways scroll, `/api/today` and `/api/report/medicines` 401, health ok with the sweep under a minute old, the same bundle index-B21-kJQn.js. **Not checked:** signed-in screens on either live app, any real phone, the medicine list on real paper, the assistant tools from the real Claude app, the ink choice rows and an Urdu name by eye. **Still the owner's:** strike lines in screen-lines.md; decisions on IMP-123, 133 to 135, 140, 158, 159, 299, 300, 306, 317, 318, 301 (second reading); real-phone checks (IMP-240, 305, 275); 018 FR-1855 waits for the iPhone trial. |
| 2026-12-25 | review-dec24 session | IMP-364 | Owner: "just a confirmation is more than enough … don't ask to click multiple items", "Build and deploy". Branch `review-dec24` from main (ed8c656). Gate green (1,359 tests). Browser suite 191 of 191 in two halves; the first run of one half stopped at CK-277 when Chrome could not open a tab, and passed on a rerun alone. Test app ccd74419, then Dad's app fd849239, no migration. **Not done:** not spoken to with a real recording on either live app; `main` does not have this commit yet, so merge `review-dec24` before the next deploy. |
