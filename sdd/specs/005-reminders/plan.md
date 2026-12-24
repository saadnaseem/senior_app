# Plan — 005-reminders

> Status: approved under D-013, 2026-12-06

## 1. Approach
- `src/shared/alerts.ts`: `STAGES`, `decideAlert(at, now, snoozeUntil, sent)` (pure: picks the latest due stage or the snooze-end alert) and `alertText()`.
- `src/worker/lib/alerts.ts`: `sweep()` loads open doses whose time is within the last 2 h 5 min, claims each send with `INSERT OR IGNORE INTO alert_sent`, then calls `deliver()` (Telegram + push, skipping muted members).
- `index.ts` default export adds `scheduled()`; `wrangler.jsonc` cron every minute.
- `/api/alerts/snooze` and `/end`; `/api/today` adds `snooze` and `muted` per dose.
- Today rows: Snooze 10 min / End alarm buttons, "Snoozed by … until …", "Alarm off on this phone".

## 2. Task groups
### TG-51 — Rules [satisfies: FR-401–FR-403, FR-406]
- [x] stages, decideAlert, words
### TG-52 — Sweep + routes [satisfies: FR-401–FR-407, NFR-401]
- [x] migration, sweep with claim, snooze, end, today payload, cron
### TG-53 — Screen [satisfies: FR-406–FR-408]
- [x] buttons and status lines on Today
### TG-54 — Tests [all]
- [x] unit, API, e2e
### TG-55 — Delivery outcome and retry [satisfies: FR-409, FR-410] (IMP-024)
- [x] migration 0008 adds attempts, delivered_at, pending, last_error to alert_sent (old rows count as delivered)
- [x] `deliver()` returns the channels that failed and can send to a subset; the sweep records the outcome
- [x] (2026-12-23) a claim owes `["all"]` until its outcome is written; retries are grouped like first sends
- [x] the next sweep reclaims a failed stage with `attempts = attempts + 1 WHERE attempts = ?` (one sweep wins) and resends to the owed channels only
### TG-56 — Reminders must arrive [satisfies: FR-404, FR-409, FR-413, FR-414, NFR-403–NFR-406] (IMP-237 to IMP-249, 2026-12-23)
- [x] `outbound()` gives up after 5 s, body included; Telegram and phones at once
- [x] one `send()` for doses, groups, tests and BP alerts; a `Courier` carries one run's signatures, call budget and counts; the caller writes everything in one batch
- [x] claim and retry check `dose_record` in the same statement
- [x] migration 0016: `circle.last_sweep_at`, indexes, `push_subscription.fail_count` and `last_error_at`; daily prune
- [x] (FR-411) snoozes are looked up by when they end, and their doses' alert rows and care dates are loaded with them; no new index: `dose_snooze_time` finds the circle's rows, and the daily prune bounds them
- [ ] the Today card for a stale sweep (batch 2) and an uptime monitor on `/api/health` (owner)
