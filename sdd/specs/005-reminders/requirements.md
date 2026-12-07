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
| FR-404 | WHEN a dose is given or skipped, THE system SHALL send no further alerts for it. | must |
| FR-405 | THE system SHALL send each stage of each dose at most once, even when two sweeps overlap. | must |
| FR-406 | WHEN a member taps Snooze 10 min on a ringing (due or overdue, unmarked) dose, THE system SHALL pause its alerts for everyone for 10 minutes, show "Snoozed by {name} until {time}" on every phone, and send one "still not marked ({name} snoozed it)" alert when the snooze ends. Snooze SHALL be refused before the time (`not_ringing`) and on a marked dose (`dose_closed`). | must |
| FR-407 | WHEN a member taps End alarm, THE system SHALL stop push alerts for that dose on that member's phones only; the dose stays open, other members and the Telegram group still get alerts, and the row shows "Alarm off on this phone". | must |
| FR-408 | Due rows SHALL offer Given, Skip, Snooze 10 min and End alarm; Snooze and End appear only while the dose is ringing. | must |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-401 | Alert latency | ≤ 1 min after the stage time (cron every minute) | API test of stage boundaries |
| NFR-402 | Free plan | 1 sweep/min = 1,440 invocations/day | arithmetic |

## 5. Interfaces & data
```
cron "* * * * *"  → sweep(env, now)
POST /api/alerts/snooze  {itemId, at} -> {until, by}
POST /api/alerts/end     {itemId, at} -> {ok}
GET  /api/today          doses[] + snooze?:{until, by} | null, muted?: boolean
```
| Entity | Fields |
|---|---|
| alert_sent | (item_id, scheduled_at, key) primary key, sent_at — key `s0`…`s7` per stage, `z<until>` for a snooze end |
| dose_snooze | id, circle_id, item_id, scheduled_at, until, snoozed_by, created_at (latest wins) |
| alert_mute | (member_id, item_id, scheduled_at), created_at |

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| Worker down 08:00–09:02 | one alert at 09:02 (the +60 stage) | FR-403 |
| Snooze at +32, ends at +42 | quiet until +42, one alert, then +45 as usual | FR-406 |
| Two people snooze | the later snooze wins | FR-406 |
| End, then someone else snoozes | snooze still applies to everyone; End stays for that member | FR-406, FR-407 |
| Dose undone after Given | alerts resume at the next stage still ahead | FR-404 |

## 7. Out of scope
Per-item alert settings, quiet hours, alerts for readings out of range (roadmap "not now").
