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
- [x] the next sweep reclaims a failed stage with `attempts = attempts + 1 WHERE attempts = ?` (one sweep wins) and resends to the owed channels only
