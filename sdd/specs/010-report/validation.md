# Validation — 010-report

> Status: approved under D-013, 2026-12-06 · Results filled 2026-12-06 (passing; MV-101 needs a real phone printer dialog)

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-901 | CK-101, CK-102, CK-104 | ✅ | real dates, ≤ 366 days, inside the chart; quick ranges in e2e |
| FR-902 | CK-102, CK-104 | ✅ | name, range, time zone, made by Omar |
| FR-903 | CK-102 | ✅ | per item due / given / skipped / not marked; latest name in range; total row |
| FR-904 | CK-102 | ✅ | skipped dose listed with time, reason and who |
| FR-905 | CK-102 | ✅ | BP readings with pulse |
| FR-906 | CK-102, CK-104 | ✅ | urine per day with entry count |
| FR-907 | CK-104 | ✅ | print media (dark phone theme): nav, range and buttons hidden; heading prints black |
| FR-908 | CK-102 | ✅ | totals equal History's day summaries for the same days |
| FR-909 | CK-104 | ✅ | no high/low/normal on the screen |
| FR-920 | CK-920 | ✅ | report.test.ts (unit) rangeFieldProblems; e2e batch6: To after today shows the message under To |
| FR-921 | CK-921 | ✅ | review-fixes.test.ts: the 08:00 insulin given at 10:00 is listed late (120 minutes, Omar); the 20:00 and next day's 08:00 are listed not marked with the dose in force (10 units, then 12 units) |
| FR-922 | CK-922 | ✅ | review-fixes.test.ts: schedule at the end of the range (Insulin, 12 units, 08:00 and 20:00) and the changes (6 Dec added 10 units, 7 Dec changed to 12 units) |
| NFR-901 | OS-101 | ✅ | items, records, measurements = 3 queries |
| NFR-902 | CK-104 | ✅ | axe 0 serious; tables with captions and header cells |
| NFR-903 | MV-101 | ⏳ | real print preview on a phone, A4 and Letter |
| FR-930 | bench | ✅ | report 90 days 280 ms → 3.7 ms; 366 days 899 ms → 12.2 ms (local, Node, warm). Cloudflare CPU on the test app: not measured |
| FR-931 | CK-931 | ✅ | review.spec.ts at 390 px: no sideways scroll on the page or in any table with an 80-character unbroken note; cells labelled from headers; tables stay tables at 900 px with "Not marked" on one line; axe clean |
| FR-932 | CK-932 | ✅ | review-2026-12-10-report.test.ts: zoneLabel gives "Pacific Time" and falls back to the id; reportDate gives "Wed, Dec 9, 2026"; review-dec10.spec.ts: the report says the zone in words and shows no IANA id |
| FR-933 | CK-933 | ✅ | review-dec10.spec.ts: item names in report tables are display:block, overflow-wrap:anywhere, min-width 8ch |
| FR-934 | CK-934 | ✅ | review-2026-12-10-report.test.ts: sameNameNotes for a stopped and a current item with one name, three items, matching notes numbered, unique names untouched |
| FR-935 | CK-935 | ✅ | review-dec11.test.ts byDateTime, and dosesOn gives no doses on the day before an item counted from today |
| FR-937 | CK-937, CK-104 | ✅ | app-web-dec23.spec.ts: the heading is there before the data; history.spec.ts: only the report shows on paper |
| FR-906 (IMP-290) | CK-906 | ✅ | app-web-dec23.spec.ts: 1,200 and 1,400 average 1,300 over 2 days, with "200 mL so far today" beside it and "so far" in the table; trends.test.ts urineLine |

| Check | Proves | File |
|---|---|---|
| CK-101 | range rules, percent | tests/unit/report.test.ts |
| CK-102 | per-item counts, skips, BP, urine, equality with History, bad ranges | tests/api/report.test.ts |
| CK-104 | e2e: report renders, print media hides nav and buttons and prints black, axe | tests/e2e/history.spec.ts |
| MV-101 | manual: print preview on a phone, A4 and Letter | after deploy |
| OS-101 | review: 3 queries | src/worker/lib/report.ts |
| CK-932 | zone in words, one date format | tests/unit/review-2026-12-10-report.test.ts, tests/e2e/review-dec10.spec.ts |
| CK-933 | names wrap in cells at 300% zoom | tests/e2e/review-dec10.spec.ts |
| CK-934 | same-name notes | tests/unit/review-2026-12-10-report.test.ts |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-907, FR-911, NFR-903 | CK-907 | ✅ | tests/e2e/clock.spec.ts: nothing past a 390 px screen; print media is black on white with no buttons, rows not split. Paper: MV-101 ⏳ |
| FR-908 | CK-294e | ✅ | totals-agree.test.ts |
| FR-909 | CK-309 | ✅ | tests/e2e/clock.spec.ts |
| NFR-902 | CK-13b | ✅ | tests/e2e/clock.spec.ts: axe |

## Medicine list (IMP-303, 2026-12-24)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-938 | CK-938 | ✅ | report.test.ts (unit): order, boxes per time and per allowed dose; report.test.ts (API): name, dose, times, limits and last given; dec24-today.spec.ts: the button prints the list in place of the report, with empty boxes, and it is not on the screen |
| FR-939 | CK-939 | ✅ | report.test.ts (API): a stopped medicine, the BP check and an Other item are absent; a waiting change is not on it; a skipped or undone dose is not "last given" |
| FR-940 | CK-940 | ✅ | dec24-today.spec.ts: 12 items (2 insulins, 8 medicines of 1 to 4 times, 2 as-needed) make a one-page PDF at A4 and at Letter. Paper: MV-101 ⏳ |

## Readings release (2026-12-24)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-941 (IMP-301) | CK-941 | ✅ | tests/unit/readings-release.test.ts: 11:59 AM is morning, 12:00 PM neither, 5:00 PM evening, both daylight-saving change days in New York, count / average / median per part, "no readings"; tests/e2e/dec24-today.spec.ts: the two lines on the report after readings at 11:59 AM, 12:00 PM and 5:00 PM, no sideways scroll, axe |
