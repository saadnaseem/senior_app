# Validation — 004-measurements

> Status: approved under D-013, 2026-12-06 · Results filled 2026-12-06 (all passing)
> Note: axe runs at the end of the page; mid-scroll the sticky tab bar covers a button, which axe flags as target-size.

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-301 | CK-41, CK-42 | ✅ | measurements.test.ts; e2e reading |
| FR-302 | CK-41, CK-42 | ✅ | measurements.test.ts; e2e 200 mL + 350 mL |
| FR-303 | CK-42, CK-44 | ✅ | total by care day resets after Dad's midnight; e2e live total |
| FR-304 | CK-42, CK-44 | ✅ | API list with optional pulse; e2e |
| FR-305 | CK-42, CK-44 | ✅ | atomic dose link, duplicate refused and not saved, non-BP refused, removal reopens |
| FR-306 | CK-42 | ✅ | earlier time kept; future / before midnight refused |
| FR-307 | CK-42, CK-44 | ✅ | soft remove, kept with who, same day only; e2e live |
| FR-311 | CK-44 | ✅ | e2e: Cancel keeps it, confirm removes it, axe on the sheet |
| FR-312 | CK-45, CK-44 | ✅ | entry-replace.test.ts: put back once, by the undoer, log keeps the removal; BP check given again; refused with who if someone gave it meanwhile; e2e Undo updates the other phone, axe |
| FR-313 | CK-45, CK-44 | ✅ | entry-replace.test.ts: one step, one "changed" line, old kept removed, re-edit / undo refused, bad values and kind change nothing, BP check stays given with new numbers, Other keeps its unit; e2e Edit prefilled, axe |
| FR-308 | CK-41, CK-42 | ✅ | unit limits + API field messages; e2e 120/130; 400/300 gives both messages (measurements.test.ts, request-id.test.ts, app-web-dec23.spec.ts, IMP-274) |
| FR-309 | CK-45 | Undo after Remove and Edit (FR-312, FR-313) | tests/api/entry-replace.test.ts |
| OS-41 | ✅ | grep: no high/low/normal wording in src/web |
| FR-310 | CK-42 | ✅ | e2e second phone updates ≤ 3 s |
| FR-320 | CK-320 | ✅ | measurement-note.test.ts: BP and urine notes saved, listed, on the BP check's row, in the day log, All activity, export and report; Edit replaces/clears, Undo puts back, 81 characters refused; e2e batch6 note typed and shown |
| FR-321 | CK-232 | ✅ | e2e batch6: at 390 px the BP row is two lines and the time one line |
| NFR-301 | CK-44 | ✅ | e2e: Add urine → 200 mL (2 taps on Today) |
| NFR-302 | CK-44 | ✅ | axe 0 serious on urine-sheet, bp-sheet, today-readings; inputMode numeric |
| FR-330 | CK-181, CK-44 | ✅ | today.spec.ts and batch8.spec.ts: "Nothing logged yet." before the first urine entry |
| FR-331 | CK-181, CK-44 | ✅ | today.spec.ts and batch8.spec.ts use getByLabel('Systolic (top)') / ('Diastolic (bottom)'); mmHg in the description |
| FR-332 | CK-180 | ✅ | measurements.test.ts formatNumber / formatMl |
| FR-334 | CK-334 | ✅ | measurements.test.ts FR-334: bpUnusual bounds; e2e today: 210/125 asks first, "Yes, save 210/125" saves, 130/80 saves at once |
| FR-335 | CK-335 | ✅ | review-2026-12-09.test.ts urineUnusual; review.spec.ts: 1,900 asks, a new number asks again, "Yes, save 1,800 mL" saves, 300 never asks |
| FR-340 | CK-340 | ✅ | review-fixes.test.ts: off by default (a 210/125 tells nobody); a member who is not admin is refused (403); 180/120 set; 150/90 sends nothing, 160/125 sends "Dad's blood pressure was recorded as 160/125 by Ayesha at 7:00 AM. That is at or above the family's alert limit of 180/120."; off again sends nothing. review-fixes.spec.ts: set on Alerts, the BP sheet says so at 121 and not at 95; axe clean |
| FR-341 | CK-341 | ✅ | review-dec10.test.ts isSugar; dec10-today.spec.ts: 123 mg/dL logged with no sugar item, one anytime item added and reused |
| FR-342 | CK-342 | ✅ | review-dec11.spec.ts: a BP sheet on yesterday's page says "Time on …" and saves to that day; the day is held in `useTakenAt` state, so a midnight change of the page's date does not move it (code review; the midnight switch itself is not driven in e2e) |
| FR-340 (IMP-245) | CK-340 | ✅ | alerts-delivery.test.ts: an edit to over the limit alerts once, further edits still over do not, under and over again does; an edit of a reading from over 6 hours ago does not; a Telegram failure is retried by the sweep; a reading removed meanwhile is not |
| FR-346 | CK-346 | ⏳ | today.spec.ts: Add new opens "Add a reading"; picking Pulse fills unit and limits; saving lands on Today with "Add Pulse" open; the value saves and shows; Pulse is in the grid and no longer offered as a pick; axe; checked in the browser |
| FR-343 | CK-343 | ⏳ | today.spec.ts: the Day field defaults to today; tomorrow and a day before the chart started are refused; yesterday 9:30 AM is sent as that moment and Today says "Saved on …" (the save is answered by the test, as a new family has no earlier days; the server side is 008 FR-706); checked in the browser |
| FR-343 (the value) | CK-343 | ⏳ | saved.test.ts: Today and a day page, same day and another day, with and without the value |
| FR-347 | CK-347 | ✅ | request-id.test.ts: same id twice returns one entry (also three at once, for BP, urine, Other and as-needed); changed values replace it and a BP check stays given; removed or changed by someone else is refused; one id is one member's; app-web-dec23.spec.ts: a save whose answer is lost, tried again, shows once |
| FR-348 | CK-348 | ⏳ | measurements.test.ts: the words the sheets hand over ("130/85", "300 mL", "Blood sugar 123 mg/dL"); today.spec.ts: Today says "Saved … on …" with the value |

| Check | Proves | File |
|---|---|---|
| CK-41 | limits and problems: 120/130 refused, pulse optional, urine 0 and 2001 refused | tests/unit/measurements.test.ts |
| CK-42 | record, total by care day, remove (same day only, kept in history), BP dose link atomic, notify | tests/api/measurements.test.ts |
| CK-44 | e2e: urine in 3 taps, total updates on second phone, BP reading via sheet, remove, axe | tests/e2e/today.spec.ts |
| OS-41 | review: no high/low/normal wording anywhere in the UI | grep |
| CK-180 | batch 8 logic: text size and theme parsing, intro visits, duplicate names, number format, compact axis labels | `tests/unit/prefs.test.ts`, `names.test.ts`, `measurements.test.ts`, `trends.test.ts` |
| CK-181 | e2e batch 8 at 390 × 844: focus to first error, chips, not found, Help, intro card, text size Largest, Dark, type radios, duplicate warning, urine empty, Trends axis; axe on each | `tests/e2e/batch8.spec.ts` |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-309 | CK-309 | ✅ | tests/e2e/clock.spec.ts: no high, low, normal or abnormal on Today, History, Trends or the report with a 191/112 reading |
| FR-310, FR-311, NFR-301 | CK-301b | ✅ | tests/e2e/clock.spec.ts: urine in two taps; the other phone follows; Remove names the entry and Cancel keeps it |
| NFR-302 | CK-13b | ✅ | tests/e2e/clock.spec.ts: axe on both sheets; number fields bring up the number pad |

## Today and forms batch (2026-12-24)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-349 (IMP-227) | CK-227 | ✅ | dec24-today.spec.ts: title, Day and Time before the value, note and button on each sheet; a time problem under its field; axe |
| FR-350 (IMP-228) | CK-228 | ✅ | measurements.test.ts, custom.test.ts |

## Readings release (2026-12-24)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-351 (IMP-304) | CK-351 | ✅ | tests/api/readings-release.test.ts: 200 characters saved on Note, 201 refused, 81 refused on another item and on a renamed Note, edit holds the same limits; tests/unit/readings-release.test.ts: isNoteItem, and the evening summary prints the note's text; tests/e2e/dec24-today.spec.ts: the Note pick, "Type the note.", 200 characters, the text on Today |
| FR-352 (IMP-302) | CK-352 | ✅ | tests/api/readings-release.test.ts: defaults, an admin's four amounts on /api/me, /api/today and a History day, a member refused, bad lists refused, one All activity line, none for the same amounts; tests/unit/readings-release.test.ts: urineAmountsProblem, urineAmountsOf; tests/e2e/dec24-today.spec.ts: set on Family, each field's problem, the sheet of another phone follows without a reload, the All activity line |
| NFR-301 | CK-301b, CK-352 | ✅ | tests/e2e/clock.spec.ts (unchanged); tests/e2e/dec24-today.spec.ts: one of the family's own amounts saves in 2 taps |
