# Requirements — 002-schedule

> Status: approved · Approved by: owner, 2026-12-06 · Last updated: 2026-12-06
> The **what & why**. Behaviour and constraints only.

## 1. Summary
Any member sets up Dad's daily care items: insulin, medicines and blood pressure checks, each with
one or more daily times in Dad's time zone. A medicine item is one dose time's set of pills
("Morning pills"), not one item per tablet. Every change is recorded with who and when, and a
change applies from the next dose on, never rewriting what was already due. Feature 003 turns this
schedule into the Today checklist.

## 2. Mission & roadmap link
- Serves: JTBD 1 (know what Dad needs today). Principle 4 ("every entry has a name and a time").
- Decisions: D-009 (any member edits, every change logged), D-010 (Dad's time zone, viewer's time alongside), D-005 (insulin is given / not given; dose text is only a reminder).
- Roadmap: Phase 1, feature 002. Needs 001 (member identity). Needed by 003.

## 3. User stories
### US-004 — Set up the schedule
As a family member I want to list what Dad takes and when, so that everyone works from the same chart.
- WHEN a member saves a new item with a type, name and at least one time, THE system SHALL add it to the schedule for every member.

### US-005 — Change the schedule safely
As a family member I want to change a time or dose when the doctor changes it, without breaking today's record.
- WHEN a member changes an item, THE system SHALL apply the change from the next dose on and record who changed what.

### US-006 — See who changed what
As the owner I want to see recent schedule changes so that a wrong edit can be spotted and fixed.

## 4. Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-101 | WHILE signed in, THE system SHALL show a Schedule tab listing every active care item as a timetable: one row per daily time, ordered by time of day in Dad's time zone. | must |
| FR-102 | THE system SHALL support three item types: insulin, medicine and BP check. | must |
| FR-103 | WHEN a member adds an item with a type, a name (1–40 chars), 1–6 distinct daily times (HH:MM, Dad's time zone), optional dose text (≤ 60 chars) and an optional "usually done by" label (≤ 30 chars), THE system SHALL save it and show it to all members. | must |
| FR-104 | WHEN the type is BP check, THE system SHALL pre-fill the name ("BP check"); a medicine item SHALL require a name typed by the member. *(IMP-316, 2026-12-24)* An insulin item SHALL start with an empty name too: its field is "Name on the pen" ("As written on the pen, for example Lantus."), it SHALL NOT be saved without one, and its dose hint asks for units. WHILE the name of an insulin item is only "Insulin" (one from before this, or typed so), THE form SHALL ask which one it is, without stopping the save. The app SHALL NEVER rename an existing item or guess its insulin, and an Insulin item stays high-alert whatever its name (FR-147). | must |
| FR-105 | WHEN a member edits an item's name, times, dose text or label, THE system SHALL save the change for all members. | must |
| FR-106 | WHEN a member stops an item, THE system SHALL ask for confirmation naming the item, then remove it from the schedule while keeping it on past records. | must |
| FR-107 | THE system SHALL record every add, edit and stop with the member, the time, and the values before and after. | must |
| FR-108 | WHEN a member opens "Recent changes", THE system SHALL list the latest 50 schedule changes, newest first, as "who · what changed · when". | should |
| FR-109 | WHEN a schedule change is saved, THE system SHALL make each dose follow the version of the item that was in force at that dose's scheduled time, so doses already past keep their old time, name and dose text. *(Owner 2026-12-24, D-045, IMP-286)* The name and dose text (with "usually given by" and High-alert) that a dose shows on Today, its History day, the logs, the report, the export and its alerts SHALL be: for an open dose, what is in force now (at its time when that is still ahead); for a given one, what was in force when it was given; for a skipped one, when it was skipped. An edit made after the dose's own day never changes it, and a time taken away or added still follows the version in force at the dose's time. | must |
| FR-110 | IF saving an edit would change the doses still ahead today (any added, removed or moved) THEN THE system SHALL show what is left today before and after, and ask whether the change starts now or tomorrow; "Start tomorrow" leaves today's list untouched. The choice SHALL be shown as a question ("When should this change start?"), not as an error, scrolled into view with both buttons. "Start now" SHALL be the main button, unless a dose of this item was already marked given or skipped today, in which case "Start tomorrow" is the main button and the screen says why. *(Revised 2026-12-06 at the owner's request: the red warning read as an error.)* A stop that removes a dose still ahead today SHALL be warned about in its confirmation. *(Revised during 003: moving 08:00 to 09:00 after the 08:00 dose was given would otherwise add a second dose today.)* *(Amended 2026-12-23, IMP-284)* An edit made while a change is waiting for tomorrow SHALL keep that change for tomorrow and start with it: nothing in force today changes. The form SHALL say "This item already has a change starting tomorrow", its Save SHALL read "Save for tomorrow", and it SHALL offer "Start everything now" (which asks the question above when it changes what is left today). Only that choice (`startsNow`) starts a waiting change early. *(Amended 2026-12-23)* A page loaded before `startsNow` existed sends only `startsTomorrow: false`; it always asked the question when the times left today differed from those in force, so then its false is that choice and starts the waiting change. When they do not differ it never asked, and the change keeps waiting. *(Review 2026-12-24, IMP-340: IF today's doses cannot be read THEN the form SHALL say so and save nothing; a failed read is never taken as "nothing marked today".)* | must |
| FR-111 | IF two members edit the same item at once THEN THE system SHALL save the first and refuse the second with "Someone just changed this — here's the latest", showing the current values. | must |
| FR-117 | A dose that already has a live record (given or skipped) SHALL stay on its day's list, in Today, History, the report and the export, with the version that scheduled it, whatever later edit or stop is saved. IF a "Start now" edit would remove from today a dose of this item that is already marked and still ahead of now THEN THE system SHALL refuse it with "Today's {time} dose is already marked. Choose Start tomorrow, or undo it first." *(Added 2026-12-07 from code review: an insulin dose marked early, then moved, vanished from every record and its new time started alerting, inviting a second injection.)* *(IMP-292)* A marked dose is matched to its time by its instant (FR-140), so a dose inside the spring-forward hour is not taken for a removed one. | must |
| FR-140 | (Refines FR-113 for the spring-forward gap; improvements IMP-034.) Each time inside the skipped hour SHALL stay its own dose, in the order of its clock time, and never share an instant with any other time of that day. Rule: let T be the first instant after the gap (the real clock then reads the gap's end, e.g. 03:00) and G the gap's length in minutes; a time m minutes into the gap (02:mm) is placed at T − (G − m) × 0.5 s, inside the last 30 seconds before the jump (02:00 → T − 30 s, 02:15 → T − 22.5 s, 02:59 → T − 0.5 s). Every real time is a whole minute, so these never meet one: they sort after the last real minute before the gap (01:59 = T − 60 s) and before the gap's end (03:00 = T). A real 03:15 stays at 03:15. Exception, gaps that start at local midnight (e.g. America/Havana): the day has no earlier instant, so a gap time is placed at T + (m + 1) × 0.5 s, still on the same care date and distinct, but after a real time at the gap's end (01:00). For alerts and "overdue" this means a gap dose is due when the clock jumps, as before. Day bounds, given-at times and viewer times keep FR-113's rule (the first instant after the gap). | must |
| FR-141 | (improvements IMP-026) Working out a day's doses SHALL compute the zone's UTC offset for each care date once and reuse it for every time of that day (falling back to the exact search only on a DST change day), and SHALL skip versions that cannot be in force on that day, with results identical to before for every non-gap time. | must |
| FR-112 | WHILE the viewer's phone is in a different time zone from Dad's, THE system SHALL show the viewer's local time next to each scheduled time. | must |
| FR-113 | IF a time is entered that does not exist or occurs twice on a daylight-saving change day THEN THE system SHALL place that day's dose at the first valid instant after the gap, or the first of the two instants. *(Gap times keep their own instants just before the jump: FR-140.)* | must |
| FR-114 | IF the circle already has 30 active items THEN THE system SHALL refuse new items. | could |
| FR-115 | WHILE the schedule is empty, THE system SHALL say so and offer "Add Dad's first item". | should |
| FR-116 | THE system SHALL refuse every schedule read and write without a valid session (as FR-012). | must |
| FR-150 | THE "What is it?" type choice in Add an item SHALL draw a visible radio circle in every option, empty when not chosen and filled when chosen, with each option at least 48 px tall (improvements IMP-059). *(IMP-355, owner 2026-12-24: every choice row in the app is ink, never the accent blue: a 2px ink border, and the chosen row is ink with on-ink words; DESIGN.md Choice.)* | should |
| FR-151 | WHEN the name typed in Add or Edit matches another item on the schedule (ignoring case and spaces at the ends), THE form SHALL warn "There is already an item called {name}. You can still save it." without stopping the save (improvements IMP-032). | should |
| FR-152 | (IMP-231) WHILE a medicine is given as needed, Add and Edit item SHALL NOT say it repeats every day or that everyone gets reminders, and its examples SHALL be of one medicine ("Paracetamol", "500 mg"), not a set of pills. The reminder words are also left out for an Other item with no times. | should |
| FR-130 | WHILE a new item is being added, IF any of its times has already passed today in Dad's zone THEN THE form SHALL say so under the times before saving, naming them ("8:00 AM has already passed today, so it starts tomorrow"), and SHALL say which times still count today, if any (FR-109 unchanged). (improvements IMP-015) | must |
| FR-132 | (improvements IMP-068) WHILE a new item is being added, IF any of its times has already passed today in Dad's zone (by the server's clock, 010 FR-915) THEN the form SHALL ask "Also count today's 2:30 AM dose?" with **No, start tomorrow** (the default, FR-130 wording) and **Yes, count it today**. Yes SHALL make the item's first version start at the beginning of Dad's care day, so those doses show on Today now (overdue once past their time) and can be given or skipped. | must |
| FR-133 | (improvements IMP-072) WHILE an item opened for editing has not loaded, its page SHALL say "Loading…" under the heading "Edit item", never "Add an item"; if it is not on the schedule, it SHALL say so. | should |
| FR-131 | User-facing text SHALL use the circle's recipient name, never a fixed "Dad": the `schedule_full` message says "<name>'s schedule has 30 items, …". (improvements IMP-051) | must |
| FR-134 | (improvements IMP-074, review 2026-12-09 blocker) THE Stop sheet SHALL warn only about today's doses of the item that are still to come AND not yet marked ("The 11:45 PM dose still to come today will not be on today's list."). A dose already given or skipped today SHALL NOT be called "still to come"; the sheet SHALL say it stays on today's list as given or skipped. IF no unmarked dose is left today THEN it SHALL say "Today's doses are done. This item won't appear from tomorrow." The sheet SHALL read today's records before it shows the warning, and say "Checking today's doses…" until then. *(Owner 2026-12-24, D-046, IMP-270)* Stopping, like any schedule change, acts from now on: every dose that has already come due stays in the record as given, skipped or not marked, on Today and in History, the report and the export, and can still be marked. Stopping never marks a dose by itself, and the sheet offers no way to clear one. | must |
| FR-135 | (improvements IMP-075, review 2026-12-09) FR-132 SHALL have no default: while a passed time is listed, neither choice is picked, and Save SHALL refuse with "Choose whether to count today's 1:00 AM dose." under the question until one is picked. A passed item is never left off today without the person having chosen it. | must |
| FR-136 | (improvements IMP-096) "What is it?" SHALL offer Exercise (for example a walk or physio). An Exercise item SHALL work like an Other item (Done, an optional number such as minutes) and SHALL be kept as Exercise in the schedule and the export. The choice is made when the item is added. | must |
| FR-137 | (improvements IMP-096) Each item on Schedule SHALL show its kind tag (FR-257: icon and colour, no visible word) next to its name. | should |
| FR-139 | (D-029, audit 2026-12-10 finding H1) WHEN a "Start now" edit takes away a time whose dose today is already given or skipped (or was itself moved here) and adds a new time, THE system SHALL treat the added time it is paired with (the pairing rule below) as that same dose: it SHALL NOT be on today's list, in Today, History, the report, the export or the alert sweep, and the marked dose SHALL say "Time changed to {time} from today. This dose counts for {time} today." (or "Now {new name}, at {time}…" when renamed). Other added times are new doses (FR-260 then applies). A later edit that keeps the moved-to time (a new name, dose text, or another time added) SHALL keep the move, and a time a dose has moved on from counts as a new dose if it is added again later (PR #24 review; IMP-297 for a dose not yet marked). Undoing the marked dose brings the moved time back as an open dose (one dose, see the amendment). The "When should this change start?" question SHALL say "Today's 11:30 PM dose was already given, so with Start now it counts for 11:31 PM. There is no second dose today." (without that last sentence when another added time is still ahead as a new dose), and Start tomorrow stays the main button only when Start now would really add a dose. A marked dose whose time is still ahead (marked early) is not moved this way: FR-117's refusal stands for it. *(Amended 2026-12-23, IMP-285)* A passed, unmarked time that a "Start now" edit moved to a time still ahead is also one dose, at the new time: the old time leaves the list (and never alerts again), and the row says "Moved from 8:00 AM". A dose moved twice is still one dose and names its first time. IF its last new time is no longer on the list (an edit took it away) THEN the latest earlier time that is still a dose stays open, so the dose is never lost; a stop before the new time ends it like any dose still ahead. Undoing the marked dose therefore leaves one open dose, at the moved-to time if that was still ahead when the edit was made. *(Amended 2026-12-23, review of IMP-285: it paired each added time with the nearest removed one, so 8:00 AM given with all four times moved 3 hours later took tonight's 11:00 PM off the list.)* **Pairing:** all the times the edit took away (given, skipped, overdue or still ahead) are paired with the times it added in the order of the day, whatever their state. Pairs never cross each other, nor a time the edit kept. Between two kept times as many are paired as can be; when there are more of one than of the other, the choice with the smallest total change of time is used, and on a tie a dose not yet marked is paired before a marked one. So 8:00 AM given, 8:00 AM, 12:00, 4:00 and 8:00 PM become 11:00 AM, 3:00, 7:00 and 11:00 PM: 11:00 AM is the given dose and the other three are open; and 8:00 AM given, 8:00 AM and 8:00 PM become 9:00 PM: tonight's dose stays, at 9:00 PM. An overdue dose paired with a time already past stays where it is. An added time still ahead is therefore left off the list only when it is paired with a dose already given or skipped, one for one. The question SHALL say "Today's 8:00 AM dose is not marked yet. With Start now it moves to 10:00 AM: one dose, not two." | must |
| FR-142 | (audit 2026-12-10) WHEN an item is added, edited or stopped, THE Schedule list SHALL show the result at once (the saved item in, the stopped item gone) without "Updating…", then refresh from the server. | should |
| FR-143 | (daily review 2026-12-10) The Stop sheet SHALL say what happens to today in one message (doses still to come, open ones, marked ones), its confirm button SHALL name the item ("Stop Morning pills", IMP-231), and Cancel has the first focus (003 FR-270). That message is information, or amber "needs attention" when a dose still to come is dropped; never the red of an error. | should |
| FR-144 | (daily review 2026-12-10) WHEN Add or Edit item has changes that are not saved and the person leaves it (Cancel, a tab, the phone's Back or closing the page), THE app SHALL ask "Discard changes? What you typed is not saved." first; saving or stopping never asks. | should |
| FR-145 | (daily review 2026-12-10) Add and Edit item SHALL say "Times are in Dad's time zone (Pacific Time). It repeats every day.", naming the zone as people say it, not its IANA id. | should |
| FR-146 | (audit 2026-12-10 R9, IMP-142) The list of schedule changes SHALL be called "Schedule changes" (link, heading, page title and the All activity link), and each change SHALL show its clock time in Dad's zone beside "7 min ago" (with the date when it was not today). | should |
| FR-147 | (IMP-287) Add and Edit item SHALL offer a "High-alert medicine" tick on an Insulin item and on a Medicine with set times. Until someone sets it, an item is high-alert when it is an Insulin item, or its name contains "insulin" or one of lantus, humalog, novorapid, novolog, basaglar, tresiba, toujeo, apidra, levemir (any case), so existing items are covered with no action. Once set, the tick wins over the name, on or off. Every later version SHALL carry it (edit, stop); renaming an item that was high-alert SHALL NOT turn it off by itself. A change of it SHALL be in the change log. 003 FR-273 and FR-276 follow it for each dose. The export's schedule table has a `high_alert` column (yes or no). | must |
| FR-148 | (IMP-273) WHEN the only time of an item that must have one is empty, THE error SHALL be "Pick a time."; "Pick a time, or remove the empty one." is for when a time can be removed. WHEN the name reaches its limit, its counter line SHALL say "40 of 40. That is the longest a name can be." | should |
| FR-138 | (review note) WHEN Yes, count it today (FR-132) is picked, the form SHALL also say that alerts for those doses start as soon as the item is saved. | could |

## 5. Non-functional requirements

| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-101 | Adding an item is quick | ≤ 30 s and one screen for a first-time user adding "Insulin 8:00, 20:00" | e2e step count; manual timing |
| NFR-102 | Time-zone maths is correct | 100% of cases in a table covering 3 zones, both DST transitions, midnight and 23:59 | unit tests on the shared conversion layer |
| NFR-103 | Accessibility | WCAG 2.2 AA; targets ≥ 48 px; text ≥ 18 px (as NFR-004) | axe in e2e + manual |
| NFR-104 | Schedule screen loads | usable ≤ 2 s on throttled 4G; client JS stays < 200 kB gzipped | Playwright CDP throttling (as CK-14) |

## 6. Constraints

| ID | Constraint | Source |
|---|---|---|
| CON-101 | All local-time ↔ UTC conversion goes through one shared module | D-010 |
| CON-102 | Schedule history is append-only: a change adds a version, never edits one | D-009, D-007 |
| CON-103 | No medical advice: no dose limits, interaction checks or suggested times | mission principle "record, don't advise" |

## 7. Interfaces & data (sketch)
```
GET    /api/schedule                 -> {timeZone, items:[{id, version, kind, name, doseText, usualBy, times:["08:00",...]}]}
POST   /api/schedule                 {kind, name, doseText?, usualBy?, times} -> item
PUT    /api/schedule/:id             {version, name, doseText?, usualBy?, times, startsTomorrow?, startsNow?, highAlert?} -> item   (409 schedule_conflict if version is stale)
DELETE /api/schedule/:id             {version}
GET    /api/schedule/changes         -> [{at, memberName, itemName, change:{field, before, after}[]}]
```
| Entity | Fields |
|---|---|
| care_item | id, circle_id, kind, created_at, created_by, stopped_at (null) |
| care_item_version | item_id, version, name, dose_text, usual_by, times (JSON array of "HH:MM"), effective_from (UTC), changed_by, change (add / edit / stop), high_alert (1, 0, or null = by name; migration 0017) |

The type of an item cannot change after it is added (stop it and add another), so past records keep a stable meaning.

| Code | HTTP | User-facing message |
|---|---|---|
| `schedule_conflict` | 409 | Someone just changed this — here's the latest. |
| `item_not_found` | 404 | That item has been stopped. |
| `schedule_full` | 409 | <recipient name>'s schedule has 30 items, which is the most it can hold. (FR-131) |
| `invalid_input` | 400 | (field-specific, e.g. "Add at least one time") |

## 8. Flows
**Add:** Schedule tab → "Add an item" → pick type → name (pre-filled for insulin / BP) → times → dose text, usually done by (optional) → Save → back to Schedule, new rows shown.
**Edit:** Schedule → tap a row → same form with current values → Save (warning first if FR-110 applies).
**Stop:** edit form → "Stop this item" → sheet "Stop Morning pills" / Cancel.
**History:** Schedule → "Recent changes".

## 9. Edge cases

| Case | Expected behaviour | Requirement |
|---|---|---|
| 8:00 dose overdue, then its time is changed to 9:00 at 10:00 | 8:00 dose stays overdue on today's record (old version); tomorrow uses 9:00 | FR-109 |
| 8:00 dose overdue, its time changed to 10:00 at 9:00, "Start now" | one open dose, 10:00, "Moved from 8:00 AM"; no more alerts for 8:00 | FR-139 |
| 8:00 given; at 9:00 8:00, 12:00, 16:00, 20:00 become 11:00, 15:00, 19:00, 23:00, "Start now" | 11:00 is the given 8:00 dose; 15:00, 19:00 and 23:00 are open and alert | FR-139 |
| 8:00 given; at 9:00 8:00, 12:00 become 12:00, 20:00, "Start now" | 12:00 was kept, so 20:00 is a new open dose | FR-139 |
| 8:00 overdue, then 8:00 and 20:00 become 21:00 at 9:00, "Start now" | 8:00 stays overdue; tonight's dose is at 21:00 | FR-139 |
| 10:00: dose text changed "Start tomorrow"; 15:00: the name is fixed | tonight keeps the old name and dose text; tomorrow has both changes | FR-110 |
| At 10:00 the 20:00 time is changed to 21:00 | asked: start now (tonight at 21:00) or tomorrow (tonight stays 20:00) | FR-109, FR-110 |
| At 08:05, after 08:00 was given, 08:00 is changed to 09:00 | asked; "Start tomorrow" keeps today to the one 08:00 dose | FR-110 |
| At 10:00 the 20:00 time is changed to 09:00 | asked: start now (nothing left today) or tomorrow | FR-110 |
| Item added at 10:00 with times 08:00 and 20:00 | only the 20:00 dose appears today | FR-109 |
| Item stopped at 10:00 with a 20:00 dose ahead | stop confirmation includes the warning | FR-106, FR-110 |
| 20:00 insulin marked Given at 19:40; at 19:45 its time is changed to 21:00 with "Start now" | refused, naming the 8:00 PM dose; "Start tomorrow" works | FR-117 |
| 20:00 insulin marked Given at 19:40; at 19:45 the item is stopped | stopped; tonight's 20:00 Given stays on Today, History, report and export | FR-117 |
| Same time entered twice | refused: "Each time can appear once" | FR-103 |
| Two items at the same time | both rows, ordered by type (insulin, medicine, BP) then name | FR-101 |
| 02:30 on spring-forward day | that day's dose just before 03:00 (T − 15 s), its own dose | FR-113, FR-140 |
| 02:15, 02:45 and 03:00 on spring-forward day (New York, 2027-03-14) | three distinct doses in that order; marking one marks only that one | FR-140 |
| 01:30 on fall-back day | first 01:30 only | FR-113 |
| Dad's time zone changed later | out of scope; times are kept as local HH:MM | — |
| Member who made a change is later removed | change still shows their name | FR-107 |

## 10. Reuse
- Session check, error shape, `readBody` + zod, Sheet, Field, Button, Message, Screen/Tabs from 001.
- `src/shared/names.ts` style for validation helpers.

## 11. Out of scope
- Weekday schedules (owner chose every day only). As-needed medicines: added in 013 (D-031).
- Per-medicine items, stock / refill tracking, photos of pills.
- Instructions notes (owner did not choose them).
- Routing reminders to the "usually done by" person (feature 005 reminds everyone).
- Grace periods and reminder timing (feature 005).
- Live push of schedule changes to open screens (feature 003 adds live sync; 002 refreshes on open and on focus).
- Changing Dad's time zone.

## 12. Decisions made while shaping
| Decision | Rationale | Alternative rejected |
|---|---|---|
| One medicine item per dose time (USER) | One tap marks the set given; simple for the caretaker | One item per medicine |
| Every day only (USER) | Covers insulin, daily pills, BP checks | Weekdays; as-needed |
| Dose text + "usually done by" label (USER) | Reminder of what and who, no extra workflow | Instructions note |
| Change applies from the next dose (USER) | History is never rewritten | Applies to all of today |
| Versioned items, dose follows version in force at its time | Makes FR-109 exact and gives the audit log for free | Separate change log + mutable item |
| Warn when a change drops a dose today | A moved insulin time must not silently vanish | Silently skip |
| Item type is fixed after adding | Past records keep a stable meaning for 008–010 | Editable type |

## 13. Assumptions
- [ASSUMED: up to 6 times per item and 30 active items]
- [ASSUMED: "usually done by" is free text, not a member pick, because the person (e.g. Mom) may not be a member]
- [ASSUMED: times are minute-precise, entered with the phone's native time picker]
- [ASSUMED: the care day for the schedule runs midnight to midnight in Dad's time zone]

## 14. Open questions
None blocking.
