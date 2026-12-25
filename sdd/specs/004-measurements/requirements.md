# Requirements — 004-measurements

> Status: approved · Approved under the owner's standing instruction (D-013), 2026-12-06

## 1. Summary
Members record blood pressure readings and urine volumes from the Today screen. Urine entries add
up to a running daily total for Dad's care day. A scheduled BP check is completed by recording the
reading itself. The app records numbers; it never judges them.

## 2. Links
JTBD 4; D-006 (each urine volume, app totals), D-016 (BP fields, midnight day), principle "record, don't advise". Roadmap Phase 1, feature 004. Needs 003.

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-301 | WHEN a member saves a BP reading with systolic (50–260) and diastolic (30–160) mmHg, systolic above diastolic, and an optional pulse (30–220 bpm), THE system SHALL record it with who and when. | must |
| FR-302 | WHEN a member saves a urine volume (1–2000 mL), THE system SHALL record it with who and when. | must |
| FR-303 | THE system SHALL show today's urine total (sum of today's entries in Dad's care day) and the entries with time and who. | must |
| FR-304 | THE system SHALL show today's BP readings with time, values, pulse and who. | must |
| FR-305 | WHILE a scheduled BP check is open, its row SHALL offer "Record reading" instead of "Given"; saving the reading SHALL mark that dose given at the reading's time and show the values on the row. | must |
| FR-306 | WHEN recording, a member MAY set an earlier time today (default now; not in the future; not before Dad's midnight). (008 FR-706 allows times on any day in the 30-day window.) | should |
| FR-307 | WHEN a member removes an entry recorded today, THE system SHALL hide it and update the total, keeping the entry in history with who removed it. (008 FR-706: any day in the 30-day window.) | must |
| FR-311 | WHEN a member taps Remove on an entry, THE system SHALL first ask in a sheet that names the entry and its time ("Remove 350 mL at 9:20 PM?"), with a red button naming it and Cancel beneath, and SHALL remove nothing until they confirm (improvements IMP-005; DESIGN.md Sheet). | must |
| FR-312 | WHEN a member removes an entry, THE section it was in SHALL say what was removed ("Removed 350 mL at 9:20 PM.") with an Undo button that stays until they change something else or leave the screen. Undo SHALL put the same values and time back as a new entry recorded by the person who tapped Undo, keep the removal in the log, and, if the entry had completed a BP check or an Other dose, complete that dose again. Undo SHALL be refused if the entry was already put back or changed (`measurement_restored`), or if someone else has since completed that dose (`dose_taken`, naming who; nothing is put back). (improvements IMP-005) *(Owner 2026-12-24, IMP-351: putting back an as-needed dose is checked against the gap and the daily limit first, 013 FR-1306.)* | must |
| FR-313 | WHEN a member taps Edit on an entry, THE system SHALL open the entry's sheet filled in with its values and time; saving SHALL replace it in one step: the old entry is kept as removed, the new one is recorded by the editor, a dose it completed stays completed (with the new reading), and the log shows one "Changed … to …" line. Editing an entry already removed or changed SHALL be refused (`measurement_gone`). The same limits as FR-301, FR-302, FR-308, 012 FR-1105 apply. (improvements IMP-005) | must |
| FR-314 | WHEN a reading linked to a scheduled check is saved, its time MAY be on the next care day, up to 2 hours after the dose time, so a 23:30 check taken at 00:10 can still be linked to it. (IMP-036) | must |
| FR-308 | THE system SHALL refuse out-of-range or malformed values with a field-specific message, for every field that is wrong at once, not one at a time (IMP-274): 400/300 marks the top and the bottom number. That the top must be higher than the bottom is said only when both are in range. | must |
| FR-309 | THE system SHALL NOT label readings or totals as high, low, normal or abnormal. | must |
| FR-310 | WHEN an entry is saved or removed, open Today screens SHALL update (as 003 FR-208). | must |
| FR-330 | WHILE no urine is logged for the day, THE urine section, where it is shown (Today and a History day page leave empty sections out, 003 FR-282, FR-291; it shows while the last entry's "Removed" note is open), SHALL say "Nothing logged yet." like the other sections, not "0 mL from 0 entries" (improvements IMP-046). | should |
| FR-331 | THE BP sheet SHALL label the fields "Systolic (top)" and "Diastolic (bottom)", each with "mmHg" beneath the label (improvements IMP-060). | should |
| FR-332 | EVERY number shown on screen or in the printed report (urine totals and entries, Other values, averages, log lines) SHALL use one format: a thousands comma, up to 3 decimals, never "-0" ("4,250 mL", "1,200.5 kg"). The CSV export keeps raw numbers (011). (improvements IMP-053) Numbers are set in the body font with tabular figures, never the monospace font, whose wide comma reads "4 , 630 mL" (IMP-082, review 2026-12-09). | should |
| FR-334 | (improvements IMP-054, owner's "build everything" 2026-12-08: option A) WHEN a BP reading is within the limits (FR-308) but far from usual (top ≥ 200 or ≤ 80, bottom ≥ 120 or ≤ 45, or pulse ≥ 150 or ≤ 40), Save SHALL first show "Check the numbers: 210/125. They are far from most readings. Save them if that is what the meter showed; otherwise change them above." and turn into "Yes, save 210/125"; a second tap saves. Changing any number asks again. It is a typo check only: it SHALL NOT say what the reading means or what to do ("Record, don't advise"). | should |
| FR-335 | (improvements IMP-079, review 2026-12-09) WHEN a typed urine amount is over 1,000 mL (still within FR-308), Save SHALL first show "Check the number: 1,900 mL. That's more than usual for one entry. Save it if that is what you measured; otherwise change it above." and turn into "Yes, save 1,900 mL"; changing the number asks again. The quick amount buttons never ask. Like FR-334 it is a typo check and never advises. | should |
| FR-340 | (D-026, review 2026-12-09 finding 10) An admin MAY set the family's own blood pressure alert limit on the Alerts screen (a top number, a bottom number, or both); it is off by default and the app suggests no number. WHEN a BP reading at or above either number is saved THEN everyone with alerts on SHALL be told, in plain words: "Dad's blood pressure was recorded as 210/125 by Saad at 2:56 AM. That is at or above the family's alert limit of 180/120." The BP sheet says so before saving. Nothing says what the reading means or what to do. The alert is recorded and retried like a dose alert (005 FR-409), unless the reading was removed or the limit turned off meanwhile. Editing a reading to a value at or above the limit alerts too (FR-345 applies), but a reading whose alert already went out is not alerted again when it is edited and still over. (IMP-245) *(Review 2026-12-24, IMP-345: a limit above the highest reading that can be entered, 260 on top or 160 below, is refused: it could never alert.)* | should |
| FR-341 | (audit and daily review 2026-12-10) Today's "Log a reading" row SHALL offer Blood sugar even when nothing records it: the first tap adds an anytime "Blood sugar" item (mg/dL, 20 to 600, no times, so it never alerts; the same as the Schedule shortcut, 012 FR-1113) and opens its entry. An item already recording sugar (unit mg/dL, or named blood sugar or glucose with a unit) is used instead, and the row then shows that item's own button. | must |
| FR-342 | (audit 2026-12-10 R7, IMP-130) A reading sheet SHALL keep the care day it was opened on: WHEN Today moves to the next day at midnight while the sheet is open, the reading is still saved on the day it was opened for. WHEN that day is not today, the time field SHALL be labelled with it ("Time on Wednesday, December 9"). | must |
| FR-343 | (owner 2026-12-13: "add readings of a previous day … by default today, and be able to change the date") A new BP reading, urine entry or Other entry SHALL have a Day field above its Time: default the day the sheet was opened for (today on Today), any day from 30 days before today (and not before the chart started) up to today (008 FR-706); a future day is refused with "That day has not happened yet.", one before the window with "Pick a day in the last 30 days." or "Pick a day from Friday, December 11, when the chart started.". A reading opened from a dose row stays on that dose's day and has no Day field. WHEN a reading is saved from Today on another day, Today SHALL say "Saved on Wednesday, December 9. It is in History." *(IMP-274, 2026-12-23: the saved message on Today and on a History day page names the value: "Saved 130/85.", or "Saved 130/85 on Wednesday, December 9." with where to find it.)* | must |
| FR-345 | (review of FR-343, 2026-12-13) The over-the-limit BP alert (FR-340) SHALL be sent only for a reading taken in the last 6 hours. A reading added for an earlier time or day is saved and shown as usual, with no alert, and its sheet says so instead of "Saving it tells everyone". | must |
| FR-346 | (owner's request, 2026-12-13: "a plus by Log a reading … where one can add anything optional") "Log a reading" on Today SHALL have an "Add new" button (with a plus) that opens an "Add a reading" page, like the Schedule's "Add an item" but only for readings: picks for common readings (Blood sugar, Temperature, Oxygen, Pulse, Weight, Pain, and Note, FR-351; one already on the list is not offered) that fill the name, unit and limits, or a name typed in, with an optional unit and limits. It never asks for times, so it never reminds or alerts. Saving adds it as an Other item with no times (002 FR-103, 012), returns to Today and opens its entry sheet, with the Day field of FR-343. It is on the Schedule from then on, where it can be changed or stopped. | must |
| FR-351 | (IMP-304, agreed plan: "a note for the next person", no new feature) The picks of "Add a reading" (FR-346) SHALL include **Note**: an Other item named Note with no unit, limits or times, so Today, History, All activity, the report and the export show its entries as any Other item's (012). On an item named Note that has no unit, the entry sheet SHALL ask for the text (label "Note", first focus, "Type the note." when empty, button "Save note") and the note MAY be up to 200 characters; every other note stays at 80 (FR-320, 012 FR-1104), checked by the server (`invalid_input`, field `note`, "Note: up to 80 characters."). THE evening summary (006 FR-507) SHALL print the text of an entry that has no number ("Note: Ate little at lunch at 2:10 PM"), and "done at 2:10 PM" only when it has no text. | must |
| FR-352 | (IMP-302, agreed plan) An admin MAY set the family's four quick amounts for the urine sheet, on Family under "Urine amounts": four whole numbers, each 1 to 2,000 mL, in rising order; anything else is refused (`invalid_input`), and a member who is not an admin is refused by the server (`not_admin`). Until one is set they are 100, 200, 300, 400 mL. Every member's urine sheet SHALL show the four in their set order (never reordered by use) and follow a change live (FR-310); a quick amount still saves in one tap (NFR-301) and never asks (FR-335). Each change SHALL be one line in All activity (008 FR-741) with who and when: "Urine amounts changed from 100, 200, 300, 400 mL to 150, 250, 350, 500 mL"; saving the same four again writes nothing. | should |
| FR-320 | A BP reading and a urine entry MAY have an optional note of up to 80 characters (as 012 FR-1105), typed in their sheets. The note SHALL be stored on the entry, shown under it in the lists on Today and a past day (and on a BP check's dose row), in the day log and All activity, in the export (blood_pressure.csv, urine.csv, audit_log.csv, data.json) and next to BP readings in the doctor report. Edit SHALL replace the note with what was typed (empty removes it); Undo after Remove SHALL put the note back. (improvements IMP-021) | must |
| FR-321 | At 390 px a BP entry row SHALL be two lines: the top/bottom numbers, then the pulse on its own line ("pulse 72"); the time column SHALL fit "12:59 PM" on one line (as 003 FR-232). (improvements IMP-044) | must |
| FR-344 | (audit 2026-12-13, IMP-167) In a reading list, Edit and Remove SHALL sit under the reading (in its column), not beside it, so the reading and the name keep the row's width at every text size; at 390 px and Largest no reading is narrower than 8 characters. FR-340 note (IMP-173): a bottom limit at or above the top limit is refused. FR-332 note (IMP-180): limits in a message use the number format ("Enter 1,000 to 5,000 mL."). | must |
| FR-347 | (IMP-247, R23 server 11) A new BP reading, urine entry, Other entry or as-needed dose MAY carry a `requestId`; the app makes one when a sheet opens and sends it with every try from that sheet, so a save that got no answer (003 FR-286) and is tried again is one entry. For one member and one id THE system SHALL keep one entry, also when two tries arrive together: WHEN the values are the same THEN it SHALL answer with the entry already saved, write nothing, and send no second alert; WHEN they differ (the person changed the sheet after the first try) THEN the new values SHALL replace the saved ones as an edit (FR-313: one live entry, a "Changed … to …" line), never be dropped. IF the entry was removed meanwhile, or changed by someone else and the new values differ, THEN it SHALL be refused (`measurement_gone`, `measurement_restored`). The as-needed check (013 FR-1306) SHALL NOT count the sheet's own first try. Phones that send no id work as before. | must |
| FR-348 | (IMP-274) WHEN a reading is saved THE message SHALL name what was saved: "Saved 130/85." ("Saved 300 mL.", "Saved Blood sugar 123 mg/dL."), with the day when it is another one (FR-343). | should |
| FR-349 | (IMP-227) EVERY reading sheet SHALL follow one pattern, top to bottom: a title that names the reading ("Add blood pressure", "Add urine", "Add Temperature"; "Change blood pressure at 2:10 PM"; a check's own name and time when it completes one), Day and Time together, the value, the note, then the button. The button SHALL read "Save reading" for anything with a number, "Mark done" or "Mark given" for an entry without one, and "Save changes" for an edit. A problem with the day or time SHALL be said right under those fields. The number field still has the first focus on a sheet that has one main number to type. The urine amount buttons still save in one tap, so the sheet says to type a note first. | should |
| FR-350 | (IMP-228) A refused number SHALL say what would be accepted: a number with decimals where only whole ones are taken says "whole numbers" with the limits ("Amount in mL: whole numbers, 1 to 2,000."), and a number past the app's own limit on an item with its own lowest or highest gives that item's limits ("Enter 20 to 600 mg/dL."). | should |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-301 | Adding urine | ≤ 3 taps with a quick-volume button | e2e |
| NFR-302 | Accessibility | WCAG 2.2 AA; numeric keypad on number fields | axe + review |

## 5. Interfaces & data
```
POST   /api/measurements   {kind:'bp', systolic, diastolic, pulse?, takenAt?, dose?:{itemId, at}, requestId?}
                           {kind:'urine', volumeMl, takenAt?, requestId?}              -> Measurement
                           (201 saved; 200 this requestId was saved before, FR-347)
DELETE /api/measurements/:id                                                           -> {ok}
PUT    /api/measurements/:id          same body as POST without dose; kind (and itemId) must match -> Measurement (FR-313)
POST   /api/measurements/:id/restore                                                   -> Measurement (FR-312)
GET    /api/today          + {bp: Measurement[], urine: Measurement[], urineTotalMl, urineAmounts: number[4]}
POST   /api/circle/urine-amounts  {amounts: number[4]}  admin only                     -> {amounts} (FR-352)
GET    /api/me             + circle.urineAmounts;  GET /api/history/:date  + urineAmounts
```
| Entity | Fields |
|---|---|
| measurement | id, circle_id, kind, systolic, diastolic, pulse, volume_ml, taken_at, care_date, recorded_by, recorded_at, removed_at, removed_by, + replaces (the entry this one edits or puts back; unique), replace_kind ('edit' / 'undo'), request_id (FR-347; unique per recorded_by) |
| custom_entry | + replaces, replace_kind, request_id (same meaning) |
| dose_record | + measurement_id |
| circle | + urine_amounts (FR-352: a JSON list of four; null = the defaults). Migration 0029 |
| circle_setting_change | id, circle_id, setting ('urine_amounts'), was, now, changed_by, changed_at (FR-352; rows are only added). Migration 0029 |

Codes: `measurement_gone` 409 "That entry was already removed.", `measurement_live` 409 "That entry is still there." (Undo on an entry not removed), `measurement_restored` 409 "That entry was already put back or changed.", `remove_past` (retired by 008: days in the 30-day window can be changed, older ones get `too_old`), plus 003's `dose_taken` / `dose_unknown`.

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| 120/130 | refused: top number must be higher | FR-308 |
| Reading for a BP dose someone just recorded | refused with who; the reading is not saved | FR-305 |
| Urine entry at 23:55 viewed after midnight | counts in yesterday | FR-303 |
| BP dose given by "Given" before this feature | stays given, no values | FR-305 |
| Undo tapped twice, or on two phones | one entry put back; the other gets `measurement_restored` | FR-312 |
| Remove a BP check reading, someone gives the check, then Undo | refused with who; nothing put back | FR-312 |
| Edit a BP check reading to new numbers | check stays given, row shows the new numbers | FR-313 |
| Save times out, tried again unchanged | one entry; the second answer is the first entry | FR-347 |
| Save times out, 130/85 corrected to 135/85, tried again | one entry, 135/85; the log says "Changed 130/85 to 135/85" | FR-347 |
| Save times out, someone removes the entry, tried again | refused with `measurement_gone`; nothing comes back unseen | FR-347 |
| Edit a urine entry to 0 mL | refused, the old entry stays | FR-313 |
| Amounts 100, 100, 300, 400 or 400, 300, 200, 100 | refused: rising order | FR-352 |
| Amounts 0, 200, 300, 400, or 2,001, or 150.5, or three of them | refused | FR-352 |
| A member who is not an admin posts amounts | refused, nothing changes | FR-352 |
| A 200-character note on the Note item; 81 characters on Weight | saved; refused | FR-351 |
| The Note item is given a unit or another name | its notes are 80 characters again | FR-351 |

## 7. Out of scope
Fluid intake, colour/notes on urine, out-of-range alerts (roadmap "not now"), past-day entry (008).
