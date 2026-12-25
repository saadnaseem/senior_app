# Requirements — 010-report

> Status: approved · Approved under the owner's standing instruction (D-013), 2026-12-06

## 1. Summary
A Doctor report screen, opened from History, builds a one-document summary for a date range:
how many doses of each item were given, skipped or not marked (with skip reasons), every blood
pressure reading, and the daily urine totals. "Print or save as PDF" uses the phone's own print
dialog. The numbers match History exactly, because they come from the same records.

## 2. Links
JTBD 5; D-020 (print from the browser, no server PDF); principle "record, don't advise".
Roadmap Phase 3, feature 010 (Phase 3 exit: a printable summary for any date range matches the
logged data). Needs 008.

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-901 | THE report SHALL cover a chosen range: quick choices of the last 7, 30 and 90 days (default 30) or any From / To dates, never before the chart started or after today, at most 366 days. | must |
| FR-915 | THE report's default range and the schedule form's "today" SHALL use Dad's clock from the server (`/api/me` returns `now`), not the phone's clock, so a phone with a wrong clock or past Dad's midnight still gets a valid default. (IMP-040) | must |
| FR-902 | THE report SHALL show Dad's name, the range with its number of days, the time zone, and when and by whom it was made. | must |
| FR-903 | For each care item in the range, THE report SHALL show doses due, given, skipped and not marked, and the share given; plus a total row. | must |
| FR-904 | THE report SHALL list every skipped dose with date, time, item, reason and who skipped it. | must |
| FR-905 | THE report SHALL list every blood pressure reading (date, time, top/bottom, pulse) with the count and average. | must |
| FR-906 | THE report SHALL list the urine total for each day that has entries, with the average per day. *(IMP-290)* As 009 FR-803: WHEN the range includes today THEN today's part-day total SHALL stay in the table, marked "so far", and SHALL NOT be in the average, the median or the day count; the line ends with "{x} mL so far today". | must |
| FR-907 | WHEN a member taps "Print or save as PDF", THE system SHALL open the browser's print dialog; the printed page SHALL hide navigation and buttons and print dark text on white whatever the phone's theme. | must |
| FR-908 | The report's counts SHALL equal History's for the same days (doses due = given + skipped + not marked, by the 008 rules). | must |
| FR-909 | THE report SHALL NOT label values high, low, normal or abnormal. | must |
| FR-910 | IF a quick choice or a From date reaches before the chart started THEN THE system SHALL say so next to the range, naming the start date and the number of days the report actually covers (improvements IMP-003). | must |
| FR-911 | THE report SHALL fit a 390 px phone screen without scrolling sideways; long names and reasons wrap. | must |
| FR-931 | (improvements IMP-076, review 2026-12-09) ON a screen narrower than 640 px each report table SHALL show as stacked rows: the first cell as the row's title, then one line per other column with its header as a label ("Given 12"). Headers SHALL never break inside a word ("Du/e"). Notes and names SHALL wrap at any point, so a long note never widens the page or the table. On paper and wider screens the tables stay tables. | must |
| FR-930 | (improvements IMP-026) The report SHALL take at most 10 ms of Worker computing for 90 days and 25 ms for 366 days on the local benchmark `scripts/bench/doses.bench.ts` (10 items x 5 versions x 3 times, America/New_York, warm isolate; run with `npx vitest run --config scripts/bench/vitest.config.ts`), using 002 FR-141; measured 280 ms and 899 ms before, 3.7 ms and 12.2 ms after. The free-plan check on the test app stays open. | should |
| FR-920 | IF the From or To date is not a usable date THEN THE report screen SHALL say which one under that field, in words ("Pick a From date on or before the To date.", "The To date can't be after today.", "A report covers up to 366 days. Pick a later From date."), and SHALL NOT ask the server until both are fixed. (improvements IMP-020) | must |
| FR-921 | (review 2026-12-09 finding 8) THE report SHALL list each dose that was due and not marked (date, time, name, dose), and each dose given 60 minutes or more after its time (date, time, name, when given, how late, by whom). | must |
| FR-922 | THE report SHALL show the schedule in force at the end of the range (name, dose, times) and each change made within the range (date; added, changed or stopped; name; dose and times). | should |
| FR-932 | (daily review 2026-12-10) THE report SHALL name the time zone in words, from the browser's generic zone name ("Times are Dad's local time, Pacific Time."), falling back to the IANA id ("America/Los_Angeles") only when the browser has no name for it; and every date in the report (range, made, cut-range note, lists, tables, entry times) SHALL use one format, "Wed, Dec 9, 2026". | must |
| FR-933 | (daily review 2026-12-10) Item names in report tables SHALL wrap inside their cell at any point and keep at least 8 characters of width, so at 300% zoom a name never shrinks to a 3-letter column. | must |
| FR-934 | (daily review 2026-12-10) WHEN two rows of Doses by item have the same name, each SHALL carry a note telling them apart from the item's own dates: "(stopped Dec 9)" for a stopped item, otherwise "(added Dec 7)"; if the notes still match, a number is added. The item dates are fetched only when names repeat, so the usual report keeps NFR-901's 4 queries. | should |
| FR-935 | (audit 2026-12-10 R6, IMP-129) The not-marked and late lists SHALL run in date, then clock-time order. An item SHALL add nothing to days before its first version took effect. | must |
| FR-936 | (audit 2026-12-13, IMP-169, IMP-180) On a phone the From and To dates SHALL be one under the other, each showing its whole date; side by side from 640 px. A percentage of doses given SHALL never read 100% with a dose missed nor 0% with one given (99% and 1%). | must |
| FR-941 | (IMP-301, the averages part) Under the count and average of FR-905, THE report SHALL give two more lines, "Morning (before noon)" and "Evening (from 5 PM)": for each, the count, the average and the median of the readings taken in that part of the day on Dad's clock (his time zone, also across a daylight-saving change). A reading before 12:00 PM is morning; one at or after 5:00 PM is evening; one from 12:00 PM to 4:59 PM is in neither and stays in the overall line, which is unchanged. A part with none says "no readings". Numbers only: no label, band or judgement (FR-909, 004 FR-309). | should |
| FR-937 | (IMP-234) The screen SHALL open with the heading "Doctor report" above the range, there while the report loads and left off the paper, where the report's own title leads. | should |
| FR-938 | (IMP-303) WHEN a member taps "Print medicine list" on the Doctor report, THE system SHALL open the print dialog with one page, "Medicine list: {name}", in place of the report: each insulin and medicine on the schedule now, in the Schedule's order (first time of day, insulin before medicine, then name; as-needed last), with its name, dose text, times, an as-needed medicine's gap and daily limit, and when it was last given (date and time, or "—"). Each time has an empty box to tick on paper today; an as-needed medicine has one box with a line for the time per dose its daily limit allows (4 with no limit). The boxes are always empty. Print only: it is not shown on the screen, nothing is stored, and it SHALL NOT carry allergies, conditions or a doctor's phone number. FR-909 holds. | should |
| FR-939 | (IMP-303) The medicine list SHALL leave out stopped items, BP checks and Other items, and use the name, dose and times in force when it is made (a change waiting for tomorrow is not on it yet). "Last given" SHALL be the latest dose marked given, set-time or as-needed, never a skipped, undone or removed one. | must |
| FR-940 | (IMP-303) A medicine list of 12 items SHALL fit one printed sheet, A4 and Letter portrait; with more, no row is split across sheets. | should |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-901 | One request | GET /api/report ≤ 4 D1 queries | code review |
| NFR-902 | Accessibility | WCAG 2.2 AA; real tables with headers | axe |
| NFR-903 | Print | fits A4 / Letter portrait; tables do not split a row across pages | review of print preview |

## 5. Interfaces & data
```
GET /api/report?from=YYYY-MM-DD&to=YYYY-MM-DD -> ReportBody
ReportBody: {recipientName, timeZone, from, to, generatedAt, generatedBy,
             items: [{itemId, name, kind, due, given, skipped, notMarked}],
             totals: {due, given, skipped, notMarked},
             skips: [{date, hhmm, name, reason, by}],
             bp: [{takenAt, systolic, diastolic, pulse}],
             urine: [{date, totalMl, entries}]}
```
GET /api/report/medicines -> MedicineListBody   (FR-938, FR-939; 2 D1 queries)
MedicineListBody: {recipientName, timeZone, generatedAt, generatedBy,
                   items: [{itemId, name, kind, doseText, times, asNeeded, lastGivenAt}]}
```
No new tables. Codes: `invalid_input` (bad dates, from after to, over 366 days), `day_unknown` (before the chart or after today).

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| Item renamed mid-range | one row under its latest name in the range | FR-903 |
| Item stopped mid-range | counted for the days it ran | FR-903 |
| Range includes today | today's doses not yet overdue are not counted | FR-908 |
| No BP readings | "No readings in this range." | FR-905 |
| Medicine list with nothing on the schedule | "No medicines on the schedule." | FR-938 |
| Medicine never given | "—" under Last given | FR-938 |
| Medicine stopped this morning, given last night | not on the list | FR-939 |
| Readings at 11:59 AM, 12:00 PM and 5:00 PM | morning, neither, evening | FR-941 |
| A reading on the day the clocks change | placed by Dad's clock that day | FR-941 |

## 7. Out of scope
Server-side PDF files, emailing the report, charts in the report (009 has them), notes for the doctor.
On the medicine list: allergies, conditions and the doctor's phone number (new health data; the owner has not decided), and a screen view of it.
