# Requirements — 013-as-needed

> Status: approved · Owner chose "As-needed medicines" from the competitor scan on 2026-12-13 and
> asked to build it with sensible defaults (D-031).

## 1. Summary
A medicine can be given **as needed** (paracetamol, a laxative, an inhaler) instead of at set
times. It never beeps. Today shows it in its own "As needed" section with when it was last given
and by whom, so a second carer does not give it again by mistake. The family may set a gap
("at least 4 hours apart") and a daily limit ("at most 4 a day"); giving it sooner or more often
asks first, on the phone and again on the server, so two phones cannot both give it unseen.

## 2. Links
D-031. Competitor scan lesson 2 (sdd/product/competitors.md). Builds on 002 (schedule), 003 (Today),
012 (entries any time, which as-needed doses reuse), 006 FR-507 (evening summary).

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-1301 | WHEN adding a Medicine, THE form SHALL ask "When is it given?" with "At set times" and "As needed". As needed has no times and two optional fields, one under the other: "Fewest hours apart" (1 to 24) and "Most doses a day" (1 to 12) *(IMP-195: were "At least ... hours apart" and "At most ... a day", side by side; the "…" stood for the number and the two boxes did not line up at Largest text)*. Insulin, BP checks and Other items cannot be as needed. | must |
| FR-1302 | An as-needed medicine SHALL never send alerts, never appear as a dose row, and never count in the status band, "not marked" or adherence. The Schedule lists it as "As needed" with its limits. | must |
| FR-1303 | Today SHALL show an "As needed" section, right after the doses (IMP-272: before the alerts and help cards, and before "Log a reading" when that follows the doses, 003 FR-282), with each as-needed medicine: its name and dose, "Last given 2:10 PM by Ayesha" (or "yesterday", or "Not given in the last 24 hours"), how many today ("2 today · at most 4"), "Next from 6:10 PM" while its gap has not passed, and a Given button. *(IMP-288)* WHEN today's doses reach the daily limit, the line SHALL say "today's limit is reached" instead of a next time. | must |
| FR-1304 | Given SHALL open a sheet: "Given now" (main), "Pick the time it was given" (that care day), Cancel. Each dose given is an entry (012) with who and when, with Edit and Remove/Undo, and in History, the doctor report and the export. | must |
| FR-1305 | WHEN the dose being given is less than its gap after (or before) another dose, or today already has its daily limit, or (with no gap set) another dose was given less than 1 hour before, THE sheet SHALL ask first: name who gave the last one and when, say the limit ("At least 4 hours apart: next from 6:10 PM"), make Cancel the main button and offer "Yes, give another now". *(IMP-288)* WHEN the daily limit is reached THE sheet SHALL say the limit, not a next time, even if the gap has not passed either. For a picked earlier time inside the gap it SHALL say "That is too close to the 10:00 AM dose: at least 4 hours apart.", naming the nearest dose, and no next time. | must |
| FR-1306 | THE server SHALL refuse such a dose with `as_needed_check` (409, naming the last dose) unless the request says the family confirmed it, so a dose given on another phone a moment ago is never missed. *(Owner 2026-12-24, IMP-351: Undo of a removed as-needed dose, 004 FR-312, is checked the same way: `as_needed_check` unless sent with `confirmed`; the Undo notice shows the check and its button becomes "Save anyway".)* | must |
| FR-1307 | Its name, dose, gap and limit SHALL be editable like any item and the change logged (002 FR-110 rules). A medicine SHALL NOT switch between set times and as needed by an edit; stop it and add it again. | must |
| FR-1308 | THE evening summary (006 FR-507) SHALL list each as-needed medicine given that day: "Paracetamol (as needed): given at 2:10 PM, 6:30 PM". | should |
| FR-1310 | (audit 2026-12-13, IMP-175, IMP-180) The check sheet's title SHALL fit its case: "Check before giving {name} again", or "{name}: today's limit is reached". "Yes, give another now" SHALL record the moment it is tapped, not when the sheet opened. A count of one reads "once". | must |
| FR-1311 | (IMP-232) An as-needed medicine SHALL be in one place on Today: today's doses are listed in its own card, under the Given button, not in a second section below. A History day, and a medicine stopped today, keep the "{name} …" section. | must |
| FR-1312 | (IMP-232) The check sheet (FR-1305) SHALL also offer "Pick the time it was given", so a dose given earlier and not logged can be entered at its real time; the picked time is checked again. *(IMP-343: a picked time in the repeated hour of the clocks-back night is the latest one that has happened, 003 FR-284, so "next from" is a full gap after the real dose.)* | must |
| FR-1313 | (IMP-189) The words of a check SHALL be true on any day: "yesterday" and "tomorrow" only for those days, otherwise the date ("on Sat, Dec 5 at 2:10 PM"), and the daily limit names the day it counts ("given 3 times on Sat, Dec 5"), "today" only for today. | must |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-1301 | Data kept | migration only adds columns; every item, version and entry kept | migration test |
| NFR-1302 | Accessibility | WCAG 2.2 AA on the section, the sheet and the form | axe in e2e |

## 5. Interfaces & data
- Migration 0015: `care_item_version.gap_hours` and `care_item_version.max_per_day` (INTEGER, null = no limit).
  An as-needed medicine is a `medicine` item whose version has no times.
- `POST /api/schedule`, `PUT /api/schedule/:id` accept `asNeeded: {gapHours, maxPerDay}` (required for a medicine with no times).
- `POST /api/measurements {kind:'custom', itemId, value:null, takenAt?, confirmed?}` gives an as-needed dose.
- Today and day bodies: `logs[]` items gain `asNeeded: {gapHours, maxPerDay, recent: [{takenAt, by}]}` (doses in the last 24 hours and any earlier ones that care day, newest first); ScheduleItem gains `asNeeded`.

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| Given at 2:10 PM, gap 4 h, tapped at 4:00 PM | asks first: "Ayesha gave it at 2:10 PM. At least 4 hours apart: next from 6:10 PM." | FR-1305 |
| Two phones tap Given within a minute, no gap set | the second is asked (server 409), not silently saved | FR-1306 |
| Given at 11:30 PM yesterday, gap 4 h, tapped 1:00 AM | asks first ("yesterday 11:30 PM") | FR-1303, FR-1305 |
| A picked earlier time between two doses | checked against both neighbours | FR-1305 |
| Limit 3 reached and the last dose was 1 h ago, gap 4 h | "It has been given 3 times today; the limit is 3 a day." No next time | FR-1305 |
| At 11:00 AM, 9:00 AM is picked; a dose was given at 10:00 AM, gap 4 h | "That is too close to the 10:00 AM dose: at least 4 hours apart." | FR-1305 |
| Dose removed | the next check ignores it | FR-1304 |
| The 25-hour day the clocks go back: limit 1 a day, given at 12:10 AM, tapped again at 11:50 PM (IMP-294) | asks first: the whole care day is looked at, not only the last 24 hours | FR-1303, FR-1305, FR-1306 |

## 7. Out of scope
Pill counts and refills; as-needed insulin (needs units); reasons for giving; alerts for a missed as-needed dose.
