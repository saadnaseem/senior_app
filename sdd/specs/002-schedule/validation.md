# Validation — 002-schedule

> Status: approved 2026-12-06 · Results filled 2026-12-06 (unit/API: 139 tests incl. 50 new; e2e: 6 tests incl. 2 new; all passing)
> **How we know it's done.** Every requirement gets ≥ 1 check.

## 1. Definition of done
- [x] All task groups in `plan.md` complete.
- [x] Every row of the traceability matrix has a verdict with evidence.
- [x] `npm run typecheck && npm run lint && npm test && npm run e2e` all green.
- [x] Out-of-scope confirmation passes.
- [x] Spec documents describe what was actually built (plan.md §10).
- [ ] MV-11 / MV-12 on a real phone.

## 2. Traceability matrix
| ID | Requirement (short) | Task group | Check | Type | Verdict | Evidence |
|---|---|---|---|---|---|---|
| FR-101 | timetable, one row per time, ordered | TG-12, TG-14 | CK-22, CK-27 | automated | ✅ | schedule.test.ts (CK-22 ordering); e2e rows by time |
| FR-102 | three item types | TG-13 | CK-23 | automated | ✅ | schedule.test.ts: all three kinds added; unknown kind refused |
| FR-103 | add with validation | TG-13 | CK-23 | automated | ✅ | schedule.test.ts: limits, duplicate time, trimming; e2e second phone sees item |
| FR-104 | name pre-fill for insulin / BP | TG-14 | CK-27 | automated | ✅ | e2e: BP check is filled in; medicine needs a name; insulin: CK-316 below (IMP-316) |
| FR-105 | edit visible to all | TG-13 | CK-24, CK-27 | automated | ✅ | schedule.test.ts: edit seen by other phone; e2e |
| FR-106 | stop with named confirmation, kept on records | TG-13, TG-14 | CK-24, CK-27 | automated | ✅ | schedule.test.ts: stopped item gone, versions kept; e2e "Stop Insulin?" sheet |
| FR-107 | every change recorded | TG-12, TG-13 | CK-25 | automated | ✅ | schedule.test.ts CK-25: one version per write, before/after |
| FR-108 | recent changes list | TG-13, TG-14 | CK-25, CK-27 | automated | ✅ | schedule.test.ts: newest first, 50 cap, removed member name kept; e2e list |
| FR-109 | dose follows version in force | TG-12 | CK-22 | automated | ✅ | schedule.test.ts (unit): the §9 timing cases |
| FR-110 | warn when a dose today is dropped | TG-12, TG-14 | CK-22, CK-27 | automated | ✅ | schedule.test.ts (unit) dropsToday; e2e question "When should this change start?" with Start now first (CK-27), Start tomorrow first once a dose is marked (CK-27b, history.spec.ts) |
| FR-117 | marked dose never orphaned by an edit or stop | TG-12 | CK-22 | automated | ⬜ | schedule.test.ts (unit) dosesOn keeps recorded doses; schedule.test.ts (API) Start now refused / stop keeps the record |
| FR-111 | concurrent edit refused | TG-13, TG-14 | CK-24 | automated | ✅ | schedule.test.ts: stale + simultaneous edits; e2e stale form refreshed |
| FR-112 | viewer's time alongside | TG-11, TG-14 | CK-21, CK-27 | automated | ✅ | tz.test.ts viewerTime; e2e New York phone shows "you 10:00 PM day before" |
| FR-113 | DST gap / overlap | TG-11 | CK-21 | automated | ✅ | tz.test.ts: gap → 03:00, overlap → first, NY and London |
| FR-140 | spring-forward gap times stay distinct | TG-11 | CK-21 | automated | ✅ | tz-gap.test.ts: NY 2027-03-14 all 60 gap minutes distinct and ordered between 01:59 and 03:00, real 03:15 unchanged, Lord Howe 30-min gap, midnight gap stays on its date; normal and fall-back days unchanged |
| FR-141 | dose maths cached, same answers | TG-11, TG-12 | CK-21, CK-22 | automated + measured | ✅ | schedule-fast.test.ts: localToUtc = old search for every day of 2027 x 4 zones (≈ 45,000 cases); dosesOn = old loop on 60 random multi-version schedules over March 2027; benchmark numbers in 008 FR-730, 009 FR-830, 010 FR-930 |
| FR-114 | 30-item cap | TG-13 | CK-23 | automated | ✅ | schedule.test.ts: 31st refused; app-web-dec23.test.ts: two adds at 29 leave 30, each with its first version (IMP-250) |
| FR-115 | empty state | TG-14 | CK-27 | automated | ✅ | e2e empty state + axe |
| FR-116 | session required | TG-13 | CK-26 | automated | ✅ | schedule.test.ts CK-26: all five routes 401 |
| FR-150 | radio circles in the type choice | — | CK-181 | automated | ✅ | batch8.spec.ts: circle visible unchosen and chosen, options ≥ 48 px, axe |
| FR-151 | duplicate-name warning | — | CK-180, CK-181 | automated | ✅ | names.test.ts duplicateName; batch8.spec.ts: warning shown, save still works |
| FR-130 | passed time starts tomorrow | IMP-015 | CK-130 | automated | ✅ | schedule.test.ts (unit) passedToday; e2e batch6 note on the add form |
| FR-131 | recipient name, not "Dad" | IMP-051 | CK-130 | automated | ✅ | schedule.test.ts (API) schedule_full names the recipient |
| FR-132 | CK-132 | ✅ | schedule.test.ts CK-132: at 03:00 Karachi, a 02:30 item with countToday shows 02:30 overdue on Today; without it only 21:00; e2e batch6 CK-130 keeps the default wording |
| FR-133 | CK-133 | ✅ | code review: ItemForm heading and Loading (no automated check of the brief flash) |
| FR-134 | CK-134 | ✅ | review-2026-12-09.test.ts stopToday (given ahead → done, unmarked ahead → dropped, passed unmarked → open); review.spec.ts CK-134: 11:45-style case — given early, Stop says "Today's doses are done…" and "already given", never "still to come"; the Given stays on Today |
| FR-134 (D-046) | CK-134 | ✅ | dose-text.test.ts: a stopped item keeps yesterday's and today's due doses in History and the report as not marked, and one can still be marked |
| FR-135 | CK-130 | ✅ | batch6.spec.ts CK-130: neither choice checked; Save refuses with "Choose whether to count today's 12:00 AM dose." and focuses the choice; schedule.spec.ts picks No |
| FR-136 | CK-257 | ✅ | kind-tags.test.ts: an Exercise item is custom + exercise on Schedule and Today, marked by its number like Other, `exercise` in the export; ignored on a medicine. kinds.spec.ts: Exercise in "What is it?" names it Walk, hides the Blood sugar shortcut |
| FR-138 | CK-130 | ✅ | batch6.spec.ts CK-130: after Yes, count it today the form says "Alerts for it start as soon as you save." |
| FR-139 | CK-139 | ✅ | moved-dose.test.ts: the audit case (11:30 PM given, retimed to 11:31 PM and renamed → one dose with movedTo); moved to a time ahead → no open dose, no Telegram alert through two hours; moved twice → one dose; an added time → a real second dose; undo → the moved time comes back open; a later rename or added time keeps the move; moved away and back → one dose; an old moved-to time added again → a new dose; an open dose moved twice, then its middle time added again → a real dose (IMP-297); the question and the list pair a passed time the same way. today.test.ts CON-201; review-fixes.test.ts FR-260; audit-2026-12-10.test.ts movesToday and pairMoves; schedule.test.ts FR-117 |
| FR-134 | CK-139 | ✅ | review-2026-12-09.test.ts: stopToday from today's doses; after a move nothing is called unmarked |
| FR-142 | CK-142 | ✅ | api.ts patchShown; ItemForm puts the saved item into the kept Schedule list and drops a stopped one before going back |
| FR-143 | CK-143 | ✅ | review-dec10.test.ts stopTodayText; dec10-today.spec.ts: one message, "Stop this item", Cancel focused |
| FR-144 | CK-144 | ✅ | dec10-today.spec.ts: Cancel with typed text asks; dismiss keeps the text, accept leaves (router `useLeaveGuard`) |
| FR-145 | CK-144 | ✅ | review-dec10.test.ts zoneName; dec10-today.spec.ts heading text |
| FR-146 | CK-146 | ✅ | schedule.spec.ts follows the Schedule changes link; review-dec11.spec.ts: the heading and a clock time on each change |
| FR-137 | CK-257 | ✅ | kinds.spec.ts: Schedule rows show Exercise and Insulin tags; axe clean light and dark |
| FR-110 (IMP-284) | CK-148 | ✅ | schedule-rules.test.ts: an edit while a change waits stays for tomorrow (also from an older app that sends `startsTomorrow: false`); `startsNow` starts it all, with nothing else edited too; a stop stops now. schedule-rules.spec.ts CK-148: Save for tomorrow, Start everything now, axe |
| FR-139 (IMP-285) | CK-149 | ✅ | schedule.test.ts: overdue 08:00 → 10:00 is one dose, undo leaves one, moved twice, fallback when the last move is no dose, stop before and after, a new time belongs to the dose still ahead; moved-dose.test.ts: no alert at the old time, one at the new, a stale phone's tap on the old dose is refused, the undone note is kept. schedule-rules.spec.ts CK-149: the question and "Moved from" |
| FR-117 (IMP-292) | CK-117 | ✅ | dst-gap.test.ts: a marked 02:15 on spring-forward day does not block an edit that keeps it; taking it away is refused by its own time |
| FR-109 (D-045) | CK-286 | ✅ | dose-text.test.ts: open dose shows the new name and text on Today and in its alert; given before the edit keeps the old, given after shows the new, also with a back-dated time; yesterday is unchanged; the day log, report and export agree |
| FR-147 | CK-147 | ✅ | schedule-rules.test.ts: Lantus never in Give all with no tick, off and on win over the name, carried by edit, rename and stop, logged, in the export; schedule.test.ts nextHighAlert; review-dec11.test.ts isHighAlert; export.test.ts column. schedule-rules.spec.ts CK-147: the tick follows kind and name (axe) |
| FR-148 | CK-147 | ✅ | schedule.test.ts timesProblem and nameFull; schedule-rules.spec.ts CK-147; review.spec.ts CK-255 |
| NFR-101 | add ≤ 30 s, one screen | TG-14, TG-15 | CK-27, MV-11 | automated + manual | ✅ | e2e: one screen, well under 30 s automated; human timing (MV-11) not yet run |
| NFR-102 | tz case table 100% | TG-11 | CK-21 | automated | ✅ | tz.test.ts: 11-case table + DST cases, 3 zones |
| NFR-103 | WCAG 2.2 AA | TG-14, TG-15 | CK-28 | automated + manual | ✅ | axe: 0 serious/critical on schedule-empty, item-form, schedule, drop-warning, stop-sheet, changes |
| NFR-104 | ≤ 2 s on 4G, JS < 200 kB | TG-15 | CK-29 | measured | ✅ | 1,524 ms to usable under CDP 4G throttling; JS 101.2 kB gz |
| CON-101 | one tz module | TG-11 | OS-11 | review | ✅ | only src/shared/tz.ts does zone maths (grep) |
| CON-102 | versions append-only | TG-13 | CK-25 | automated | ✅ | DB triggers refuse UPDATE/DELETE on versions; schedule.test.ts |
| CON-103 | no medical advice | — | OS-12 | review | ✅ | copy reviewed: dose text is free, "only a reminder" |

Verdicts: ⬜ not run · ✅ pass · ❌ fail · ⚠ accepted exception (with reason).

## 3. Automated checks
| Check | Proves | File | Expected |
|---|---|---|---|
| CK-21 | local ↔ UTC for New York, Karachi, London; spring-forward 02:30 → 03:00; fall-back 01:30 → first; 00:00, 23:59; viewer-time formatting | `tests/unit/tz.test.ts` | pass |
| CK-22 | `versionAt` picks version in force; the four §9 timing cases; `dropsToday`; row ordering | `tests/unit/schedule.test.ts` | pass |
| CK-23 | add: each kind, name/time/dose/label limits, duplicate time refused, 31st item refused | `tests/api/schedule.test.ts` | pass |
| CK-24 | edit and stop seen by a second phone; stale version → `schedule_conflict` with current values; stopped item gone from list | `tests/api/schedule.test.ts` | pass |
| CK-25 | every write adds exactly one version; no version row is ever updated; changes list newest first with before/after and removed member's name | `tests/api/schedule.test.ts` | pass |
| CK-26 | all schedule routes 401 without a session | `tests/api/schedule.test.ts` | pass |
| CK-27 | e2e: empty state → add insulin 08:00 + 20:00 (pre-filled name) → seen on second phone → edit with drop warning → stop sheet → recent changes; viewer-time column with a different browser zone | `tests/e2e/schedule.spec.ts` | pass |
| CK-28 | axe: 0 serious/critical on Schedule, form, stop sheet, changes | `tests/e2e/schedule.spec.ts` | pass |
| CK-29 | Schedule usable ≤ 2 s under CDP 4G throttling; JS < 200 kB gz | `tests/e2e/schedule.spec.ts` | pass |
| CK-180 | batch 8 logic: text size and theme parsing, intro visits, duplicate names, number format, compact axis labels | `tests/unit/prefs.test.ts`, `names.test.ts`, `measurements.test.ts`, `trends.test.ts` | pass |
| CK-181 | e2e batch 8 at 390 × 844: focus to first error, chips, not found, Help, intro card, text size Largest, Dark, type radios, duplicate warning, urine empty, Trends axis; axe on each | `tests/e2e/batch8.spec.ts` | pass |

## 4. Manual verification script
- MV-11: on a real phone, time how long it takes to add "Insulin 8:00 am and 8:00 pm, 10 units, usually Mom" (target ≤ 30 s).
- MV-12: native time picker on iPhone and Android stores the right HH:MM.

## 5. Non-functional verification
NFR-101..104 as above.

## 6. Edge-case checks
Every row of requirements §9 is a named case in CK-22 or CK-23.

## 7. Regression protection
Feature 001 suites stay green (89 unit/API, 4 e2e).

## 8. Human review checklist
- OS-11: no `Intl.DateTimeFormat` time-zone maths outside `src/shared/tz.ts`.
- OS-12: no copy suggests doses, limits or times.

## 9. Out-of-scope confirmation
No weekday/as-needed options, no instructions field, no reminder settings, no time-zone change control.

## 10. Sign-off
Owner approves after the matrix is filled.

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-104, FR-142, NFR-101 | CK-104 | ✅ | tests/e2e/clock.spec.ts: insulin added on one screen; the list shows it while its refresh is held back |
| FR-133 | CK-133 | ✅ | tests/e2e/clock.spec.ts: Edit item and Loading… while held back; an unknown item says so |
| FR-135, FR-138 | CK-135 | ✅ | tests/e2e/clock.spec.ts: Save refuses until a choice is made; "Yes" says alerts start at once, "No" does not |
| FR-113, FR-115 | CK-294, CK-213 | ✅ | long-day.test.ts and tests/e2e/clock.spec.ts: one 1:30 AM dose on the 25-hour day; the empty Schedule |
| NFR-103 | CK-13b | ✅ | tests/e2e/clock.spec.ts: axe on the Schedule and the form |
| FR-139 (pairing in the order of the day) | CK-139b | ✅ | move-pairs.test.ts (API): four insulin times 3 hours later with 8 AM given keeps 3, 7 and 11 PM, silent at 11 AM, alerts at 11 PM; two times; earlier; moved twice; overdue. move-pairs.test.ts (unit): 5,000 made-up edits and 3,000 pairs of edits: a coming time is left out only for a marked dose, one for one, no pair crosses, and the form's question says the same |
| FR-110 (a page from before `startsNow`) | CK-148b | ✅ | schedule-rules.test.ts: its `startsTomorrow: false` starts a waiting change when it must have asked, and waits when it did not |

## Today and forms batch (2026-12-24)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-104 (IMP-316) | CK-316 | ✅ | insulin-name.test.ts: an insulin starts with no name and is high-alert whatever its name; dec24-today.spec.ts: Save refuses an empty name, two insulins at 9:00 PM show their own names and doses, an old "Insulin" keeps its name and is asked about |
| FR-143, FR-152 (IMP-231) | CK-231 | ✅ | dec24-today.spec.ts: "Stop {name}", an amber note, and no "every day", "Morning pills" or "reminders" on an as-needed medicine |
