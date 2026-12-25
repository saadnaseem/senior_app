# Requirements — 005-reminders

> Status: approved · Approved under the owner's standing instruction (D-013), 2026-12-06

## 1. Summary
A sweep runs every minute. For each open dose it sends a reminder at the dose time, a whole-family
"overdue" alert 30 minutes later, and repeats every 15 minutes until 2 hours after the time.
Marking the dose Given or Skipped stops it. Snooze pauses it for everyone for 10 minutes; End stops
it on one member's phones only. Alerts go out through Telegram (006) and web push (007).

## 2. Links
JTBD 3; D-014 (30 min grace), D-015 (Given / Skip / Snooze / End). Roadmap Phase 2, feature 005. Needs 003.

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-401 | WHEN a dose reaches its time and has no record, THE system SHALL send a reminder naming Dad, the item, the time, the dose text and who usually does it. | must |
| FR-402 | WHILE a dose stays open, THE system SHALL send an "overdue" alert at +30 min and a "still not marked" alert at +45, +60, +75, +90, +105 and +120 min, then stop. | must |
| FR-403 | IF sweeps were missed (downtime), THE system SHALL send only the latest due stage, not a backlog. | must |
| FR-404 | WHEN a dose is given or skipped, THE system SHALL send no further alerts for it. The claim or retry of a stage SHALL itself check that the dose is still unmarked, so a dose marked after the sweep read the chart is not alerted (IMP-248). | must |
| FR-405 | THE system SHALL send each stage of each dose at most once, even when two sweeps overlap. | must |
| FR-406 | WHEN a member taps Snooze 10 min on a ringing (due or overdue, unmarked) dose, THE system SHALL pause its alerts for everyone for 10 minutes, show "Snoozed by {name} until {time}" on every phone, and send one "still not marked ({name} snoozed it)" alert when the snooze ends. Snooze SHALL be refused before the time (`not_ringing`) and on a marked dose (`dose_closed`). | must |
| FR-407 | WHEN a member taps End alarm, THE system SHALL stop push alerts for that dose on that member's phones only; the dose stays open, other members and the Telegram group still get alerts, and the row shows "Alarm off on this phone". | must |
| FR-408 | Due rows SHALL offer Given, Skip, Snooze 10 min and End alarm; Snooze and End appear only while the dose is ringing. *(IMP-277, 2026-12-23: ringing ends with the dose's last alert: 2 hours after its time, or when a snooze that is still running then ends. After that the row offers Given and Skip only, since nothing is left to snooze or end.)* | must |
| FR-409 | IF a stage's delivery fails on a channel (the Telegram group or one phone), THE system SHALL resend that stage at the next sweeps to the failed channels only, up to 3 attempts in all within 10 minutes of the first, and only while the dose is open, not snoozed and no later stage has gone out. A channel that received the stage SHALL never be sent it again (IMP-024). A stage is owed in full ("all") from the moment it is claimed until its outcome is written, so a stage claimed but with no outcome after 90 seconds (the sweep died in between) is resent in full; if only the outcome was lost, this can repeat an alert, which is preferred to losing one (IMP-237). A failed combined alert (FR-412) is resent as one combined alert, naming the doses still open (IMP-246). *(Review 2026-12-24, IMP-357: a resend whose owed channels were all held back by the call budget, NFR-406, made no call and is not one of the 3 attempts.)* | must |
| FR-410 | THE system SHALL record each stage's delivery outcome (delivered time, attempts, channels still owed, last error) next to its claim, so a failed alert is visible rather than silently counted as sent. | should |
| FR-411 | WHEN a snooze the server accepted ends, THE system SHALL send its "snooze over" alert once, however late the dose is (past the 2-hour window, or on an earlier day), if the dose is still on the chart and unmarked. A snooze that a later one replaced sends nothing. (IMP-035) *(Amended 2026-12-23: a snooze taken more than about 130 minutes after the dose never rang, because the sweep looked snoozes up by the dose's time instead of by when they end.)* | must |
| FR-412 | WHEN two or more open doses share a time and reach the same stage in one sweep (reminder, overdue or still not marked), THE system SHALL send one combined alert naming each of them ("Dad: 3 doses at 8:00 AM are due now: Insulin, Morning pills, BP check.") as one Telegram message and one push per phone, instead of one per dose. A phone that ended the alarm for some of them is told only about the rest; Snooze and End on the combined notification act on every dose in it. Snooze-over alerts stay one per dose. (IMP-024) | must |
| FR-413 | (review finding 2) THE alert at the last stage (2 hours late) SHALL say it is the last alert and that the dose stays on the chart until someone marks it ("Last alert: Insulin 8:00 AM still not marked"), for one dose and for a combined alert. A "snooze over" alert at or after 2 hours says the same. (IMP-289) | should |
| FR-414 | (IMP-238) Each call to Telegram or a push service SHALL be given up after 5 seconds, and counts as failed (FR-409). Telegram and the phones SHALL be sent to at the same time, so neither waits for the other. A Telegram call that timed out, or that was answered "too many requests" (429), SHALL NOT be repeated in the same sweep; the next sweep retries it. | must |
| FR-415 | (owner 2026-12-23: "Yes, hide them", IMP-183; written as FR-414 on `agent-mcp-spike`) WHILE no phone in the circle has alerts on and no Telegram group is connected (007 FR-612: nobody would be alerted), a ringing dose's row SHALL NOT offer Snooze 10 min or End alarm: there is no alarm to snooze or end. Given and Skip stay, and a snooze already taken still shows "Snoozed by …". Until the app knows who is alerted, the buttons show. This narrows FR-408. | should |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-401 | Alert latency | ≤ 1 min after the stage time (cron every minute) | API test of stage boundaries |
| NFR-402 | Free plan | 1 sweep/min = 1,440 invocations/day | arithmetic |
| NFR-403 | (IMP-239) A stopped sweep is noticed | each finished sweep records its time; more than 5 minutes after the last one, `/api/health` answers 503. `/api/health` and `/api/today` carry `sweepAgeMin` (whole minutes). A sweep that failed in any part does not count as finished | API tests |
| NFR-404 | (IMP-241) Sweep reads do not grow with the chart's age | every statement of a sweep that reads a growing table uses an index | API test, `EXPLAIN QUERY PLAN` |
| NFR-405 | (IMP-241) Alert bookkeeping is pruned | once a day, `alert_sent`, `dose_snooze` and `alert_mute` rows for times more than 7 days ago are deleted, but a snooze is kept until 7 days after it ends and an alert row until 7 days after it was sent, so pruning neither loses a snooze nor repeats its alert (FR-411); dose records and readings never are | API test |
| NFR-406 | (IMP-242) Sweep cost | one VAPID signature per push service per sweep; delivery results written in one batch per alert; at most 45 outbound calls per sweep (the free plan allows 50 per run), the rest are owed to the next sweep. CPU time per run: not measured yet | API tests |

## 5. Interfaces & data
```
cron "* * * * *"  → sweep(env, now)
POST /api/alerts/snooze  {itemId, at} -> {until, by}
POST /api/alerts/end     {itemId, at} -> {ok}
GET  /api/today          doses[] + snooze?:{until, by} | null, muted?: boolean; sweepAgeMin: number | null
GET  /api/health         -> 200 | 503 {ok, time, sweepAgeMin: number | null}
```
| Entity | Fields |
|---|---|
| circle | + last_sweep_at (0016, NFR-403) |
| alert_sent | (item_id, scheduled_at, key) primary key, sent_at — key `s0`…`s7` per stage, `z<until>` for a snooze end; attempts, delivered_at, pending (JSON list of channels still owed: `telegram`, `push:<subscription id>`, or `all` while no outcome is known), last_error (0008, FR-409/FR-410). A BP limit alert (004 FR-340) is a row too: item_id `bp:<measurement id>`, key `bp` |
| dose_snooze | id, circle_id, item_id, scheduled_at, until, snoozed_by, created_at (latest wins) |
| alert_mute | (member_id, item_id, scheduled_at), created_at |

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| Worker down 08:00–09:02 | one alert at 09:02 (the +60 stage) | FR-403 |
| Snooze at +32, ends at +42 | quiet until +42, one alert, then +45 as usual | FR-406 |
| Two people snooze | the later snooze wins | FR-406 |
| Last alert at +120, snoozed at +131 | "Snoozed until" +141, one alert at +141, then nothing | FR-411 |
| Snoozed at +180, then given, or moved to a later time, before +190 | nothing at +190 | FR-411, FR-404 |
| Snoozed at +180, then its item is stopped | the dose was already due, so it stays on the chart as not marked (002 FR-109) and rings at +190 | FR-411 |
| End, then someone else snoozes | snooze still applies to everyone; End stays for that member | FR-406, FR-407 |
| Dose undone after Given | alerts resume at the next stage still ahead | FR-404 |
| Telegram down at 08:00, back at 08:01 | the 08:00 reminder reaches the group at 08:01, phones are not sent it twice | FR-409 |
| Telegram down for 10 min | 3 attempts, then the stage is given up; the +30 stage still comes | FR-409 |
| Sweep dies between claim and delivery | nothing for 90 s, then the next sweep sends the stage in full | FR-409 |
| Sweep dies after delivery, before the outcome is written | the stage is sent once more: a repeated alert is better than a lost one | FR-409 |
| Telegram hangs | the phones get the alert at once; Telegram is given up after 5 s and retried by the next sweep | FR-414 |
| No sweep has ever run (new install, local server) | `sweepAgeMin` is null, `/api/health` answers 200 and nothing is called an outage; the clock starts with the first sweep. A chart that already existed when 0016 was applied starts its clock then | NFR-403 |
| The database does not answer | `/api/health` answers 503 | NFR-403 |

## 7. Out of scope
Per-item alert settings, quiet hours, alerts for readings out of range (roadmap "not now").
