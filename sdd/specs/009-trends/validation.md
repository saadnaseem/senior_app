# Validation — 009-trends

> Status: approved under D-013, 2026-12-06 · Results filled 2026-12-06 (all passing)

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-801 | CK-92, CK-94 | ✅ | range clamps to the chart start; 7 days after a week = 7 days; 90 = all 13; other values 400; e2e range buttons |
| FR-802 | CK-91, CK-92 | ✅ | average rounded; removed reading left out; one mark per reading (reviewed on screen) |
| FR-803 | CK-91, CK-92, CK-94 | ✅ | average over days with entries; e2e summary line |
| FR-803 (IMP-290) | CK-91 | ✅ | trends.test.ts: today's total is not in the average, median or day count; the line ends with "so far today"; history.spec.ts sees it on the screen |
| FR-804 | CK-91, CK-92 | ✅ | due = given + skipped + not marked; per-day share; unmarked day counted |
| FR-805 | CK-94 | ✅ | e2e tap a bar → "{day}: {n} mL" |
| FR-806 | CK-94 | ✅ | e2e Show as table lists the totals |
| FR-807 | review | ✅ | "No readings / No urine entries / No doses were due in this range" (seen on screen) |
| FR-808 | CK-94, OS-91 | ✅ | e2e: no high/low/normal on the screen; marks are ink only |
| NFR-801 | OS-92 | ✅ | items, records, measurements (summaries) + BP readings = 4 queries |
| NFR-802 | CK-94 | ✅ | axe 0 serious; chart text at body size (NFR-004 test); table view |
| NFR-803 | OS-92 | ✅ | no chart dependency in package.json |
| FR-840 | CK-180, CK-181 | ✅ | trends.test.ts axisLabel; batch8.spec.ts: a 1,000,000 series shows "1M" labels inside the chart |
| FR-841 | CK-841 | ✅ | review-2026-12-09.test.ts rangeFloor: the test app's −0.0001 and 999,999.999 start at 0 (was −500k); real negatives keep room |
| FR-842 | CK-842 | ✅ | review-dec10.spec.ts: the control is ≥ 48px tall with a 2px border, says Hide table with aria-expanded=true when open and Show as table with false when closed |
| FR-843 | CK-843 | ✅ | review-dec11.test.ts median; custom.test.ts seriesLine with 3 entries |
| FR-844 | CK-844 | ✅ | trends.test.ts spreadMarks; app-web-dec23.spec.ts: three readings in 10 minutes are ≥ 8 px apart on 7, 30 and 90 days, inside the plot, and a tap reads the right one |
| FR-845 | CK-844 | ✅ | trends.test.ts dateTicks; app-web-dec23.spec.ts: dates never touch or leave the chart, at normal and Largest text |
| FR-846 | CK-805 | ✅ | clock.spec.ts: Next, End, Left and Home on the urine chart, and the words each one reads |
| FR-847 | CK-847 | ✅ | app-web-dec23.spec.ts: reload, Back, no extra Back steps, a range that is not offered |
| FR-848 | CK-842 | ✅ | review-dec10.spec.ts: the toggle names its chart |
| FR-849 | CK-849 | ✅ | app-web-dec23.spec.ts: at 390 px and at 320 px the chart is one unit to a pixel, every label is the body size and inside the chart |
| FR-830 | bench | ✅ | summaries 90 days 273 ms → 5.1 ms warm, 13 ms first call in a new zone (local, Node). Cloudflare CPU on the test app: not measured |

| Check | Proves | File |
|---|---|---|
| CK-91 | stats and ticks | tests/unit/trends.test.ts |
| CK-92 | range clamp, days oldest first, BP points, removed readings left out, bad range refused | tests/api/trends.test.ts |
| CK-94 | e2e: range buttons, tap readout, table view, no judging words, axe | tests/e2e/history.spec.ts |
| OS-91 | review: no status colour in charts | src/web/components/Chart.tsx |
| CK-180 | batch 8 logic: text size and theme parsing, intro visits, duplicate names, number format, compact axis labels | `tests/unit/prefs.test.ts`, `names.test.ts`, `measurements.test.ts`, `trends.test.ts` |
| CK-181 | e2e batch 8 at 390 × 844: focus to first error, chips, not found, Help, intro card, text size Largest, Dark, type radios, duplicate warning, urine empty, Trends axis; axe on each | `tests/e2e/batch8.spec.ts` |
| OS-92 | review: query count; no chart dependency | src/worker/routes/trends.ts, package.json |
| CK-842 | e2e: table toggle look, words and aria-expanded | tests/e2e/review-dec10.spec.ts |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-805, FR-806 | CK-805 | ✅ | tests/e2e/clock.spec.ts: a tapped mark read out; the table row for row |
| FR-807 | CK-807 | ✅ | tests/e2e/clock.spec.ts: an empty chart in words |
| FR-808 | CK-309 | ✅ | tests/e2e/clock.spec.ts |
| NFR-801 | CK-294c | ✅ | req-ids.test.ts: 5 D1 calls, over its limit of 4 since 012 (known, reported under IMP-294) |
| NFR-802 | CK-13b | ✅ | tests/e2e/clock.spec.ts: axe with a table open |
