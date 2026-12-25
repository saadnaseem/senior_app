# Requirements — 009-trends

> Status: approved · Approved under the owner's standing instruction (D-013), 2026-12-06

## 1. Summary
A Trends screen, opened from History, shows three charts over the last 7, 30 or 90 days: blood
pressure readings, the daily urine total, and the share of doses given each day. Each chart has a
plain summary line above it, a tap-to-read value, and a table view. The charts show numbers only;
they never say high, low or normal.

## 2. Links
JTBD 5; principle "record, don't advise" (004 FR-309); DESIGN.md (colour means status only, so
charts use ink); D-019. Roadmap Phase 3, feature 009. Needs 004, 008.

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-801 | THE Trends screen SHALL offer ranges of 7, 30 and 90 days ending today, in one row above the charts (default 30). A range never starts before the chart started. | must |
| FR-802 | THE blood pressure chart SHALL draw each reading as one mark from the bottom number to the top number at the time it was taken, on one mmHg axis, with a summary line "{n} readings · average {top}/{bottom}". | must |
| FR-803 | THE urine chart SHALL draw one bar per day for the day's total, with a summary line "Average {x} mL a day, over the {n} days with entries" (audit 2026-12-10: the line names its denominator). *(IMP-290)* Today's bar is drawn, but today's part-day total SHALL NOT be in the average, the median or the day count; the line ends with "{x} mL so far today". | must |
| FR-804 | THE doses chart SHALL draw one bar per day for the share of that day's doses that were given (days with no doses due have no bar), with a summary line "{given} of {due} doses given ({p}%) · {skipped} skipped · {notMarked} not marked". | must |
| FR-805 | WHEN a member taps a mark, THE chart SHALL show that mark's date (and time for BP) and values in words above it. | must |
| FR-806 | Each chart SHALL have a "Show as table" view listing the same values. | must |
| FR-807 | WHEN a range has no data for a chart, it SHALL say so in words instead of drawing an empty chart. | must |
| FR-808 | THE charts SHALL NOT colour, label or band values as high, low, normal or abnormal. | must |
| FR-840 | THE chart axis labels SHALL use the 004 FR-332 format, shortened from 10,000 up ("10k", "1.5M", "-20k"), and the chart SHALL leave enough room on the left for its longest label at the phone's text size, so labels never overlap the plot, each other, or the edge (improvements IMP-053). | should |
| FR-841 | (improvements IMP-083, review 2026-12-09) A range chart's axis SHALL start at 0 when no value is below 0, and the space added below the lowest value SHALL never go below 0 unless a value does; a value just below 0 (within 2% of the chart's span) SHALL NOT pull the axis down by the padding ("−500k" for a −0.0001 entry). | should |
| FR-842 | (daily review 2026-12-10) Each chart's "Show as table" control (FR-806) SHALL look like a ghost button (blue outline, 2px border, rounded, at least 48px tall), read "Hide table" while the table is open, and expose whether it is open (`aria-expanded`). | should |
| FR-843 | (audit 2026-12-10 R8, IMP-141) WHEN a summary covers 3 or more numbers, it SHALL give the median beside the average (BP "median 126/80", urine per day, Other items), so one extreme reading is visible as such. The reading count stays first. A target band is not built (owner decision). | should |
| FR-844 | (N13, IMP-269) On a range chart no two marks SHALL be closer than 8 px: marks nearer than that are moved apart as little as possible, in time order, and stay inside the plot (when there are too many to fit, they share the width evenly). Tapping picks the nearest mark; its words give the exact time. Picking another range clears the tapped mark. The plot keeps 16 px clear on the right. | should |
| FR-845 | (W6, IMP-269) Under a chart SHALL be a date about every 7 days ("Dec 7"), closer on the 7-day range and further apart when the text size or 90 days leaves no room; labels never touch. Everywhere else dates read as 008 FR-737. | should |
| FR-846 | (IMP-192) A chart SHALL be readable without a precise tap: once a day or reading is picked, "Previous" and "Next" buttons (48 px or taller) under the chart step one at a time. Each chart SHALL take keyboard focus as a slider: Left/Down and Right/Up step, Home and End go to the first and last, and the value in words is its `aria-valuetext`. The table (FR-806) stays. | should |
| FR-847 | (IMP-236) The picked range SHALL be in the address (`/trends?days=90`), so a reload and the phone's Back keep it; anything but 7, 30 or 90 means 30. Picking a range adds no step to Back. | should |
| FR-848 | (IMP-236) Each "Show as table" control SHALL name its chart to a screen reader ("Show as table: Urine total per day"). | should |
| FR-849 | (IMP-195) A chart SHALL be drawn at the width it has on the page, so its axis and date text is the body size (18 px at Normal, growing with the phone's text size) on every screen, never scaled with the chart (it was about 15 px on a 320 px phone and 30 px on a tablet). The chart keeps its shape and is at least 200 px tall. | should |
| FR-830 | (improvements IMP-026) Trends at 90 days SHALL take at most 10 ms of Worker computing on the local benchmark `scripts/bench/doses.bench.ts` (10 items x 5 versions x 3 times, America/New_York, warm isolate; run with `npx vitest run --config scripts/bench/vitest.config.ts`), using 002 FR-141; measured 273 ms before, 5.1 ms after (13 ms for the first request in a fresh isolate). The free-plan check on the test app stays open. | should |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-801 | One request per range | GET /api/trends ≤ 4 D1 queries | code review + API test |
| NFR-802 | Accessibility | WCAG 2.2 AA; values reachable without colour or pointer (table) | axe + review |
| NFR-803 | No chart library | hand-built SVG | review |

## 5. Interfaces & data
```
GET /api/trends?days=7|30|90 -> {from, to, days: DaySummary[] (oldest first), bp: BpPoint[]}
BpPoint: {takenAt, systolic, diastolic, pulse}
```
No new tables. Code `invalid_input` for any other `days`.

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| Chart started 3 days ago, 30-day range | 3 days shown | FR-801 |
| Today's later doses | not counted as missed (008 FR-702 rule) | FR-804 |
| Removed readings | not shown | FR-802, FR-803 |
| One BP reading | one mark, axis padded around it | FR-802 |

## 7. Out of scope
Comparing periods, targets or reference bands, pulse chart (pulse is in the table), export (010).
