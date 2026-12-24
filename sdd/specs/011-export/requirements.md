# Requirements — 011-export

> Status: approved · Owner asked 2026-12-06: "give option to export, and export in reasonable format that it can always be processed and downloaded"

## 1. Summary
An Export screen, opened from History, downloads everything in the care chart as one ZIP file of
plain CSV tables (one per kind of record), a `data.json` with the raw records, and a `README.txt`
that explains every column. CSV opens in Excel, Numbers, Google Sheets, R and Python; ZIP opens on
every phone and computer. Nothing is left out: undone doses and removed readings are in the audit
log, so the export is a complete copy of the chart.

## 2. Links
D-021 (ZIP of CSV built on the phone). Owner request above; JTBD 5. Needs 002, 003, 004, 008.

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-1001 | WHEN a member taps "Download all data", THE system SHALL download one file named `seniorApp-export-YYYY-MM-DD.zip` (today in Dad's zone) covering the whole chart, from the day it started to now. | must |
| FR-1002 | THE ZIP SHALL hold `doses.csv` (every dose that came due, with outcome given / skipped / not marked, given time, reason, who and when), `blood_pressure.csv`, `urine.csv`, `daily_summary.csv`, `schedule.csv` (every version of every item), `audit_log.csv`, `data.json` and `README.txt`. | must |
| FR-1003 | `doses.csv`, `daily_summary.csv`, `blood_pressure.csv` and `urine.csv` SHALL hold only live records and use the 008 counting rules, so their counts equal History's. | must |
| FR-1004 | `audit_log.csv` SHALL hold every dose record and reading ever saved, including undone and removed ones, with who saved and who undid or removed each and when. | must |
| FR-1005 | Every CSV SHALL be UTF-8 with a header row, comma separated, RFC 4180 quoting, one row per record; each row's main time SHALL appear as Dad's local `date` (YYYY-MM-DD) and `time` (HH:MM) columns, other local times as `YYYY-MM-DD HH:MM`, and every time also as a UTC ISO 8601 `_utc` column. | must |
| FR-1006 | A text cell that starts with `=`, `+`, `-`, `@`, tab or carriage return SHALL be prefixed with `'` so a spreadsheet does not run it as a formula. | must |
| FR-1007 | THE export SHALL NOT contain PINs, PIN hashes, session ids, the invite link or token, or alert subscription keys. | must |
| FR-1008 | Only signed-in members SHALL be able to export. | must |
| FR-1009 | THE Export screen SHALL say what the file holds and that it contains health information to keep private. | must |
| FR-1010 | (R23 server 15, IMP-251) THE app SHALL fetch the chart one calendar year at a time (`GET /api/export?year=YYYY`) and join the years on the phone into the same one file, so the server never holds more than a year of records. Joined, the years SHALL equal the whole chart: nothing missing, nothing twice. A year outside the chart is refused with `invalid_input`. WHILE it works the button SHALL say which year. | must |
| FR-1011 | (IMP-190) As-needed doses (013) SHALL be in their own `as_needed.csv` (date, time, item, dose, note, given_by, item_id, given_at_utc), not in `other.csv`; `audit_log.csv` SHALL call them "as-needed dose" with the value "given". `schedule.csv` SHALL end with `as_needed` (yes / no), `min_hours_apart` and `max_per_day` (empty = no limit). | should |
| FR-1012 | (IMP-234) The Export screen SHALL have its button before the list of files, and SHALL use plain words: no programming languages, no UTC, and the time zone in words (010 FR-932). The README keeps the technical detail. | should |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-1001 | Worker cost | GET /api/export ≤ 5 D1 queries, the fifth for the emergency info (015 FR-1509), independent of how long the chart is; no CSV or ZIP work on the Worker | code review |
| NFR-1002 | Standard file | the ZIP passes `unzip -t`; files use the stored method with correct CRC-32 | unit test + manual |
| NFR-1003 | Accessibility | WCAG 2.2 AA | axe |

## 5. Interfaces & data
```
GET /api/export?year=YYYY -> ExportBody with that year's records and every item (FR-1010)
GET /api/export -> ExportBody, everything (an app opened before FR-1010)
ExportBody: {format: 1, recipientName, timeZone, startDate, generatedAt, generatedBy,
             items: [{id, kind, versions: [{version, change, name, doseText, usualBy, times,
                      effectiveFrom, savedAt, changedBy}]}],
             doses: [{itemId, scheduledAt, careDate, status, reason, givenAt, by, recordedAt,
                      undoneAt, undoneBy}],
             readings: [{kind, systolic, diastolic, pulse, volumeMl, takenAt, careDate, by,
                         recordedAt, removedAt, removedBy}]}
```
No new tables. People appear by name only.

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| Item renamed | each dose row carries the name in force that day; schedule.csv keeps every version | FR-1002 |
| Dose given, undone, given again | doses.csv shows the live one; audit_log.csv shows all three steps | FR-1003, FR-1004 |
| Today's doses not yet overdue and unmarked | not in doses.csv | FR-1003 |
| Name or reason with comma, quote or new line | quoted per RFC 4180 | FR-1005 |
| Reason "=HYPERLINK(...)" | written as `'=HYPERLINK(...)` | FR-1006 |
| Empty chart | ZIP still has every file with header rows | FR-1002 |

## 7. Out of scope
Importing an export back, scheduled or emailed exports, choosing a date range (the report has ranges), Excel `.xlsx` files.
