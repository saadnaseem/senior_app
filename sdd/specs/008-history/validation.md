# Validation — 008-history

> Status: approved under D-013, 2026-12-06 · Results filled 2026-12-06 (all passing)
> The e2e chart starts on the day of the run, so past-day corrections are proven in the API tests.

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-701 | CK-82, CK-84 | ✅ | newest first; 33 days → pages of 30 + 3, `more` flag; e2e list |
| FR-702 | CK-81, CK-82, CK-84 | ✅ | given / skipped / not marked counts, urine total, BP count; future doses not counted |
| FR-703 | CK-82 | ✅ | past day shows the doses scheduled then; an item added later is not on it |
| FR-704 | CK-82, CK-84 | ✅ | log has given, skipped, undone, added, removed with who; e2e log visible |
| FR-705 | CK-81, CK-82 | ✅ | corrections made the next day are `late`; same-day entries are not |
| FR-706 | CK-82 | ✅ | mark given at 20:10 yesterday, skip with reason, undo, add and remove urine on a past day |
| FR-707 | CK-82 | ✅ | 31 days back: view only, dose and reading refused with `too_old`; 30 days back still open; 003/004 tests updated |
| FR-708 | CK-82, CK-84 | ✅ | before midnight / future given time refused; days before the chart, future and invalid dates 404 |
| FR-709 | OS-82 | ✅ | the widened routes are the existing ones, which call `notify` after writes |
| FR-710 | CK-84 | ✅ | today's row opens Today; Previous day disabled on the first day |
| FR-711 | CK-85, CK-86 | ✅ | newest first across days, who/when/late/date, edit folded, paging with equal times, bad cursor; e2e line visible |
| FR-712 | CK-86 | ✅ | e2e: History button opens All activity; Recent changes links to it |
| FR-720 | CK-720 | ✅ | history.test.ts (unit) jumpProblem; e2e batch6: picking a day opens it, a future day is refused |
| FR-721 | CK-720 | ✅ | e2e batch6: the line is shown |
| NFR-701 | OS-81 | ✅ | `summaries()` runs 3 queries for a page |
| NFR-702 | CK-84, CK-86 | ✅ | axe 0 serious on history and day (and All activity, CK-86) |
| NFR-703 | OS-83 | ✅ | `activity()` runs 7 queries a page (items + 2 per table) |
| FR-722 | CK-87 | ✅ | history.test.ts CK-87: what / item / who filters, choices, paging within a filter, bad values refused; e2e history: Show → Urine narrows the list, axe on the filters |
| FR-723 | CK-723 | ✅ | history.test.ts (unit) doseLine / doseCounts; History and Trends both call doseCounts |
| FR-723 (wording) | CK-723 | ✅ | history.test.ts and review-2026-12-09.test.ts: "0 of 1 given so far · 12 still to do"; a finished day "12 of 13 given" |
| FR-731 | CK-731 | ✅ | review-2026-12-09.test.ts itemChoices; review.spec.ts: two "Twin QA" items show as · 8:00 AM and · 9:00 PM |
| FR-732 | CK-732 | ✅ | review-dec10.spec.ts: /history/2026-02-31 shows "That date isn't valid" and Back to History, no "March", no Try again, axe clean; review-2026-12-10-report.test.ts realCareDate. App.tsx startRoute skips the prefetch for it, and the e2e checks no /api/history request goes out |
| FR-735 | CK-735 | ✅ | app-web-dec23.spec.ts: both old addresses open the real screens |
| FR-736 | CK-736 | ✅ | app-web-dec23.test.ts: scheduled first, used stopped ones after, unused left out, the picked one stays; app-web-dec23.spec.ts: the "Stopped items" group |
| FR-737 | CK-737 | ✅ | format.test.ts: shortDate, dateWithYear, monthDay; history.spec.ts and review-dec11.spec.ts check the format on screen |
| FR-738 | CK-738 | ✅ | as-needed.test.ts: the log and All activity say "given"; Show → Doses has it, Other readings does not |
| FR-739 | CK-739 | ✅ | history.test.ts: before the start, after today and a date that is not real; history.spec.ts: on the day page |
| FR-740 | CK-740 | ✅ | app-web-dec23.spec.ts: the date field against the room it needs, Normal and Largest |
| FR-724 | CK-88 | ✅ | history.test.ts CK-88: add / edit (times 20:00 → 21:00) / stop with who and when; schedule lines page with 49 urine lines, no repeats; CK-87 what=schedule and item filter |
| FR-725 | CK-725 | ✅ | backlog.test.ts CK-725: item name, person, reason and note found; % and _ literal; combined with Show; blank or 61 characters refused. backlog.spec.ts: search on a phone, axe clean |
| FR-730 | bench | ✅ | `scripts/bench/doses.bench.ts`: summaries 30 days 91 ms → 2.4 ms (local, Node, warm). Cloudflare CPU on the test app: not measured (no deploy from this batch) |

| Check | Proves | File |
|---|---|---|
| CK-81 | window, summary counts | tests/unit/history.test.ts |
| CK-82 | list, day, log, corrections in and out of the window, unknown days, paging | tests/api/history.test.ts |
| CK-84 | e2e: History tab, today's summary, day view and log, unknown day, axe | tests/e2e/history.spec.ts |
| CK-85 | All activity: order, paging, who/when, edit folding, cursor | tests/api/history.test.ts |
| CK-86 | e2e: All activity from History and Recent changes, axe | tests/e2e/history.spec.ts |
| CK-732 | invalid day address | tests/e2e/review-dec10.spec.ts, tests/unit/review-2026-12-10-report.test.ts |
| OS-81 | review: list built from 3 queries | src/worker/lib/history.ts |
| OS-82 | review: corrections reuse routes that notify | src/worker/routes/{today,measurements}.ts |
| OS-83 | review: All activity built from 8 queries with LIMIT, no per-day loop | src/worker/lib/activity.ts |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-709, FR-710, FR-733, FR-734 | CK-710 | ✅ | tests/e2e/clock.spec.ts: the day either side, a fix seen on the other phone within 3 s, Undo names who and when, an unknown day leads back |
| FR-723 | CK-294e | ✅ | totals-agree.test.ts: History's sums, the report's totals and daily_summary.csv are equal over a fortnight |
| NFR-701, NFR-703 | CK-294c | ✅ | req-ids.test.ts: counts D1 calls; they do not grow with the chart. All activity is 11, over its limit of 8 (known, reported under IMP-294) |
| NFR-702 | CK-13b | ✅ | tests/e2e/clock.spec.ts: axe on History, a day and All activity |

## Today and forms batch (2026-12-24)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-739 (IMP-230) | CK-230 | ✅ | dec24-today.spec.ts: a day to come and a day before the chart |

## Readings release (2026-12-24)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-741 | CK-352 | ✅ | tests/api/readings-release.test.ts: setting lines in time order with entries, Done by, Search, the Show filter, paging; req-ids.test.ts: a chart that never changed a setting keeps 11 queries (one more after the first change, not counted by a test) |
