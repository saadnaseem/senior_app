# Plan — 008-history

> Status: approved under D-013, 2026-12-06

## 1. Approach
- `src/shared/history.ts`: `CORRECTION_DAYS`, `editableFrom(today)`, `summarize(doses, bp, urine)`, log types.
- `src/worker/lib/history.ts`: `checkEditable(date, circle, t)` (too_old / day_unknown), `summaries(from, to)` from one items load + one records query + one measurements query, `dayLog(date)`.
- `/api/history` and `/api/history/:date` (routes/history.ts).
- Widen the windows: POST /doses (date in window), undo (window instead of today), measurements POST (takenAt within window, care_date from takenAt) and DELETE (window).
- Web: fourth tab History; `History.tsx` list; `Day.tsx` day view reusing Chip, SkipSheet, TimeSheet (exported from Today, with a day label and default time), Readings (day label) and the reading sheets (date + default time).

## 2. Task groups
### TG-81 — Rules [satisfies: FR-702, FR-705, FR-707]
- [x] window, summary, log types
### TG-82 — API [satisfies: FR-701–FR-709, NFR-701]
- [x] history routes, widened windows, notify
### TG-83 — Screens [satisfies: FR-701–FR-706, FR-710, NFR-702]
- [x] tab, list, day view, corrections
### TG-84 — Tests [all]
- [x] unit, API, e2e; update 003/004 tests for the wider window
