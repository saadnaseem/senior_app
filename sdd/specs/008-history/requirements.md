# Requirements — 008-history

> Status: approved · Approved under the owner's standing instruction (D-013), 2026-12-06

## 1. Summary
A History tab lists every care day from the day the chart started, newest first, each with a
one-line summary. Opening a day shows its doses, readings and urine total, and a log of everything
recorded for it, including undone and removed entries. Days in the last 30 can be corrected: mark a
missed dose given (at the time it was really given) or skipped, undo or change a record, add or
remove a reading. Nothing is ever deleted; every change shows who made it and when, and entries
added after the day are marked "added later".

## 2. Links
JTBD 5; D-018 (30-day correction window). Roadmap Phase 3, feature 008. Needs 003, 004.
Replaces the "today only" limits of 003 FR-205 (undo) and 004 FR-306/FR-307 (time, remove).

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-701 | THE History tab SHALL list care days from today back to the day the chart started, newest first, 30 at a time with "Show older days". | must |
| FR-702 | Each day in the list SHALL show: doses given, skipped and not marked (out of the day's total; a dose counts as not marked once overdue, D-014), the urine total and the number of BP readings, only when there are any ("Urine 1,200 mL · 2 BP readings"; a day with neither says "No readings", never "Urine 0 mL · 0 BP" — IMP-196d). A day with doses not marked SHALL say so with the overdue colour, an icon and words. | must |
| FR-703 | WHEN a member opens a past day, THE system SHALL show that day's doses as scheduled on that day (the schedule version in force then), each Given, Skipped or Not marked with who and when, plus BP readings and urine entries with the total. | must |
| FR-704 | THE day SHALL show a log of everything recorded for it, oldest first: marked given / skipped, undone, reading or urine added / removed / changed / put back (004 FR-312, FR-313), each with who and the date and time it was done. Undone and removed entries stay in the log. | must |
| FR-705 | An entry recorded after its care day ended SHALL be marked "added later" in the log and on the row. | must |
| FR-706 | WHILE a day is within the correction window (today and the 30 days before), members SHALL be able to: mark a not-marked dose given at a time they choose (default the dose time) or skipped with a reason; undo a record; change a given time; add a BP reading or urine entry at a time on that day; remove a reading or urine entry. | must |
| FR-707 | IF a change targets a day older than the window, THE system SHALL refuse it with `too_old` ("Days more than 30 days ago can no longer be changed.") and the day SHALL show as view only. | must |
| FR-708 | THE system SHALL refuse times in the future, times before the day's midnight, days in the future and days before the chart started. | must |
| FR-709 | WHEN a correction is saved, open History and Today screens SHALL update (as 003 FR-208). | must |
| FR-710 | The day view SHALL offer Previous day / Next day, and today's row SHALL open the Today screen. | should |
| FR-711 | (IMP-006) An "All activity" screen SHALL list everything recorded on every care day of the chart, newest first by when it was done, 50 at a time with "Show more". Each line SHALL use the same words as the day's log (FR-704), with who, the date and time it was done, "added later" (FR-705) and a link to its care day. An Edit is one "changed" line (its removal is folded in, 004 FR-313). *(Review 2026-12-24, IMP-357: a time change, 003 FR-216, is one "Changed the time" line here too.)* | must |
| FR-712 | (IMP-006) The History screen SHALL show an "All activity" button near the top, and Recent changes (002 FR-108) SHALL link to All activity. | must |
| FR-730 | (improvements IMP-026) A History page (30 days) SHALL take at most 5 ms of Worker computing on the local benchmark `scripts/bench/doses.bench.ts` (10 items x 5 versions x 3 times, America/New_York, warm isolate; run with `npx vitest run --config scripts/bench/vitest.config.ts`), using 002 FR-141; measured 91 ms before, 2.4 ms after. Whether Cloudflare's free-plan CPU limit holds is checked on the test app (Workers logs CPU time), not here. | should |
| FR-720 | (IMP-016) The History screen SHALL have a "Go to a day" date field limited to the chart's days (from the day it started to today) with an "Open day" button that opens that day (today opens Today); a date outside those days SHALL get a message under the field and open nothing. | must |
| FR-721 | (IMP-016) The History screen SHALL say, near the top, that entries can be added or fixed on today and the 30 days before (FR-706), by opening the day. Filters are FR-722; free-text search is not part of this. | must |
| FR-722 | (IMP-016) All activity (FR-711) SHALL offer three labelled lists: **Show** (Everything, Doses, Blood pressure, Urine, Other readings), **Which item** (All items or one schedule item; shown only for Everything, Doses and Other readings, since readings have no item) and **Done by** (Anyone or one member, including people who have left). The server SHALL apply them, so "Show more" pages within the filter; a value that is not one of the choices SHALL be refused with `invalid_input`. With no matching lines the screen SHALL say "Nothing matches these filters." with a Clear filters button. *(Review 2026-12-24, IMP-338: "Show more" adds to the newest list, and a page asked for under another filter is dropped.)* | should |
| FR-723 | (improvements IMP-071) History and Trends SHALL count a day's doses the same way: due = given + skipped + not marked (009 FR-804); doses still ahead or due right now are "still to do". A History row SHALL read "3 doses: 2 given" (a past day), "6 doses: 2 given, 4 to come" (today), "5 doses, none due yet" or "No doses", with skipped and not marked beside it (wording IMP-116, review 2026-12-09: "3 of 4 given so far · 2 still to do" was hard to add up); Trends' per-day words add ", N still to do", and its summary SHALL say what it counts: "Of 26 doses due so far: 6 given (23%) · 3 skipped · 17 not marked". (Wording changed by IMP-087, review 2026-12-09: "0 of 1 given · 12 still open" read as 12 missed doses.) | must |
| FR-724 | (improvements IMP-070) All activity SHALL include schedule changes (added, changed with before → after, stopped) with who and when, in time order with everything else, paged the same way; **Show** SHALL offer **Schedule changes**, and **Which item** and **Done by** apply to them. Each opens Recent changes. | should |
| FR-741 | (004 FR-352, IMP-302) All activity SHALL include each change of a circle setting an admin made (today: the urine amounts) as one line with who and when, in time order and paged with everything else. It has no care day: its link opens Family. It shows while **Show** is Everything and **Which item** is All items; **Done by** and Search (the person's name, or "urine amounts") apply. Its query runs only once a setting was ever changed, so a chart that never changed one keeps its count (NFR-703). | should |
| FR-725 | (improvements IMP-091) All activity SHALL have a Search box above the lists. A search (1–60 characters, submitted with Search or Enter) SHALL keep the lines whose item name (any version), person, or note or skip reason contains the words, any case, together with the other filters, and pages keep it. "%" and "_" are plain characters. Clear filters empties it. | could |
| FR-731 | (improvements IMP-089, review 2026-12-09) The "Which item" choices in All activity SHALL tell items with the same name apart, adding their times and "stopped" when stopped ("Pills · 8:00 AM", "Pills · 9:00 PM (stopped)"). | should |
| FR-732 | (improvements IMP-143, daily review 2026-12-10) IF a day's address holds a date that does not exist ("/history/2026-02-31") THEN THE day screen SHALL show the heading "That date isn't valid", a sentence saying so, and a link back to History, and SHALL NOT ask the server; it SHALL NOT roll the date over to another day ("Tuesday, March 3") or offer Try again. | must |
| FR-733 | (audit 2026-12-13, IMP-166, IMP-182) Notes. FR-725: the search is a plain "contains" and SHALL work for all 60 characters in any script (it failed with a server error past 50 bytes). A day outside the chart SHALL offer "Back to History", not "Try again". | must |
| FR-734 | (T13 IMP-188) On a past day, Undo SHALL always ask first, naming who recorded the entry and when, as 003 FR-258 does on Today (every record on a past day is older than 5 minutes); Cancel leaves it as it is. | must |
| FR-735 | (N, IMP-274) `/history/trends` and `/history/report` SHALL open Trends and the Doctor report, not "Page not found". | could |
| FR-736 | (B23, IMP-278) "Which item" (FR-722) SHALL list the items on the schedule first, then, under "Stopped items", only the stopped ones that have a dose marked or an entry recorded; one added and stopped without ever being used is left out (Search still finds its schedule changes). The item picked now always stays in the list. | should |
| FR-737 | (IMP-269) Dates with a weekday SHALL read one way on every screen: "Mon, Dec 7" ("Mon, Dec 7, 2026" where the year matters: the report and the chart's start). Headings keep the day in full, "Monday, December 7". | should |
| FR-738 | (IMP-190) An as-needed dose (013) SHALL read "Added Paracetamol (as needed): given at 2:10 PM" in the day's log and All activity, never "Done". In All activity **Show** (FR-722) it SHALL be under **Doses**, not **Other readings**. | should |
| FR-739 | (IMP-230) A day that is not in the chart SHALL say why: "That day has not happened yet." for a day after today, "The chart started on Sun, Dec 6, 2026." for a day before the start. The code stays `day_unknown`. The server gives the reason and the day page shows it, with "Back to History" (FR-733) and Previous day off. | should |
| FR-740 | (IMP-235) At every text size on a 390 px phone the "Go to a day" field SHALL show its whole date; "Open day" goes under it when both do not fit. The first day of the list SHALL start on the first screen (844 px tall), above the tab bar. | should |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-701 | History list response | one request for 30 days; ≤ 4 D1 queries | code review + API test |
| NFR-702 | Accessibility | WCAG 2.2 AA | axe |
| NFR-703 | All activity page response | one request per page of 50; ≤ 8 D1 queries (the eighth: which stopped items were ever used, FR-736), independent of how many days the chart has | code review + API test |

## 5. Interfaces & data
```
GET /api/history?before=YYYY-MM-DD   -> {days: DaySummary[], startDate, editableFrom, more}
GET /api/history/activity?before=<cursor> -> {entries: ActivityEntry[], timeZone, more, next?}
GET /api/history/:date               -> DayBody {date, timeZone, now, editable, doses, bp, urine, urineTotalMl, log}
POST /api/doses, POST /api/doses/:id/undo, POST/DELETE /api/measurements   (window widened to 30 days)
```
DaySummary: date, total, given, skipped, notMarked, urineTotalMl, bpCount.
LogEntry: at, by, late, and either {kind:'dose', action:'given'|'skipped'|'undone', name, hhmm, givenAt, reason, reading}
or {kind:'bp'|'urine', action:'added'|'removed', value, takenAt}.
ActivityEntry: LogEntry plus `date` (its care day) and `key` (unique per line). The cursor is
`<at>~<key>` of the last line shown; lines are ordered by `at` then `key`, both descending, so equal
times never skip or repeat a line across pages. A bad cursor is `invalid_input`.
No new tables: dose_record.undone_* and measurement.removed_* already keep the trail.
Codes: `too_old` 409, `day_unknown` 404 "That day is not in the care chart." (for a real date, the reason: FR-739) (`undo_past`, `remove_past` retired).

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| Item added on the 3rd at 10:00 with an 08:00 dose | the 3rd shows no 08:00 dose (002 FR-109) | FR-703 |
| Dose time changed on the 5th | days before the 5th show the old time | FR-703 |
| Item stopped last week | its doses still show on the days it ran | FR-703 |
| Yesterday's dose marked given today | Given, "added later", log line dated today | FR-705 |
| Corrected, then undone, then marked again | log shows all three; summary uses the live one | FR-704 |
| 23:00 insulin given at 00:15 | record it on that day with its real time, 00:15; it is saved as the next day's 00:15 (003 FR-284, 2026-12-23) | FR-706 |
| Yesterday's reading changed today | All activity: one "Changed" line at today's time, for yesterday, added later | FR-711 |
| Three things recorded in the same second, page boundary between them | each shows exactly once | FR-711 |
| Two phones correct the same dose | the second gets 003's `dose_taken` naming who | FR-706 |

## 7. Out of scope
Editing the reason or reading of an existing entry (undo and re-enter instead), times after the
care day's midnight, notes on a day, export (010).
