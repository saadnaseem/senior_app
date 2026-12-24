# Validation — 005-reminders

> Status: approved under D-013, 2026-12-06 · Results filled 2026-12-06 (all passing)

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-401 | CK-51, CK-52 | ✅ | reminder at the time with dose text and "Usually"; nothing a minute before |
| FR-402 | CK-51, CK-52 | ✅ | sweeps every 5 min for 140 min send at 0, 30, 45, 60, 75, 90, 105, 120 only |
| FR-403 | CK-51 | ✅ | first sweep at +62 sends only stage s3 |
| FR-404 | CK-52 | ✅ | given before +45: no more sends |
| FR-405 | CK-52 | ✅ | two sweeps at once send one Telegram message |
| FR-406 | CK-51, CK-52, CK-54 | ✅ | quiet until the snooze ends, one "Ayesha snoozed it" alert, +30 still follows; refused early / when marked; e2e shows "Snoozed by Omar until" |
| FR-407 | CK-52, CK-54 | ✅ | after End only the other phone and Telegram get the +30 alert; dose still due; e2e "Alarm off on this phone" |
| FR-409 | CK-55 | ✅ | Telegram or a phone down for one sweep: the stage arrives at the next sweep, once, on the failed channel only; a success is not repeated; attempts stop at 3 and after 10 min; no retry while snoozed or after the next stage |
| FR-410 | CK-55 | ✅ | alert_sent row shows attempts, delivered_at, pending and last_error |
| FR-411 | CK-57, CK-411 | ✅ | last alert at +120, snoozed at +126, +131, +180 or +600 min: rings once, 10 min later, in sweeps every minute; snoozed again: only the snooze that ran out rings; given or moved meanwhile: quiet; item stopped: the due dose is still on the chart and rings; Telegram down for one sweep: retried, once; two sweeps at once: once; a dose 3 days old rings; the daily prune during and after the snooze of an 8-day-old dose neither loses nor repeats it |
| FR-413 | CK-413 | ✅ | backlog.test.ts (unit): 120 min reads "Last alert: …", 105 min reads "Still not marked"; the combined alert too |
| FR-404 (IMP-248) | CK-404 | ✅ | a dose marked between the sweep's read and its claim is not alerted, the others at that time are; nor is its retry sent |
| FR-409 (IMP-237, IMP-246) | CK-409 | ✅ | died after claiming at 08:00: nothing at 08:01, one Telegram message and one push at 08:02; outcome lost after sending: repeated once; one failing alert does not stop the others; a failed combined alert is retried as one message naming the doses still open |
| FR-413 (IMP-289) | CK-413 | ✅ | a snooze-over at 120 min says it is the last alert, at 119 min it does not |
| FR-414 | CK-414 | ✅ | unit: aborted at 5 s, also when the body stalls; API: with Telegram hanging the phone has its push before the sweep ends and `pending` is `["telegram"]`; one call only after a timeout or a 429 |
| FR-415 | CK-415 | ✅ | clock.spec.ts CK-408: with no phone and no group, a ringing dose shows Given and Skip only; told that one phone has alerts on, Snooze and End alarm too |
| NFR-403 | CK-N403 | ✅ | 5 min after a sweep 200, 6 min 503; Today carries the age; never swept: 200 and null; a failed sweep is not counted; database down: 503. The Today card is not built (batch 2) |
| NFR-404 | CK-N404 | ✅ | EXPLAIN QUERY PLAN of every statement of a sweep, its retries and the prune: no scan except `circle` (one row) |
| NFR-405 | CK-N404 | ✅ | through the cron handler: kept until 7 days, then gone at 10:17 UTC; the dose record stays |
| NFR-406 | CK-N404 | ✅ calls and signatures · ⏳ CPU | two alerts to six phones on two services: 2 signatures; 20 phones and three alerts: 43 calls, the other 20 a minute later. CPU time per run is not measured |
| FR-408 | CK-54 | ✅ | e2e: no Snooze before the time; Snooze appears when due; dose-rules.test.ts: ringing at +1 h 59, not at +2 h 01, and until a running snooze ends; dec23-today.spec.ts CK-277: the row drops both |
| NFR-401 | CK-52 | ✅ | stage boundaries hit on the minute |
| NFR-402 | — | ✅ | one cron trigger per minute |

| Check | Proves | File |
|---|---|---|
| CK-51 | decideAlert stages, catch-up, snooze end; alert words | tests/unit/alerts.test.ts |
| CK-52 | sweep end to end with stand-in Telegram and push; snooze/end routes | tests/api/alerts.test.ts |
| CK-404, CK-409, CK-414, CK-N403, CK-N404 | a sweep that dies, hangs or races; its age; its cost | tests/api/alerts-delivery.test.ts, tests/unit/outbound.test.ts |
| CK-57 | a snooze at +118 min still ends with its alert (IMP-035) | tests/api/alerts-coverage.test.ts |
| CK-411 | a snooze at any lateness rings once | tests/api/alerts-late-snooze.test.ts |
| CK-55 | sweep retries a failed delivery (IMP-024) | tests/api/alerts.test.ts |
| CK-54 | e2e: ringing dose shows Snooze / End, status lines, axe | tests/e2e/today.spec.ts |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-408 | CK-408 | ✅ | tests/e2e/clock.spec.ts: Given and Skip before the time; Snooze and End too once it rings; End alarm quiets this phone only |
| FR-401, FR-402, FR-403 | CK-294 | ✅ | long-day.test.ts: each stage once, on time, on the 25-hour day |
| NFR-401 | CK-294c | ✅ | req-ids.test.ts |
| NFR-402 | CK-294d | ✅ | e2e-clock.test.ts: one trigger a minute in wrangler.jsonc |
