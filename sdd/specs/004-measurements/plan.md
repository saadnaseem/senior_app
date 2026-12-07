# Plan — 004-measurements

> Status: approved under D-013, 2026-12-06

## 1. Approach
- `measurement` table (one row per reading or volume; soft remove). `dose_record.measurement_id` links a BP check dose to its reading.
- `src/shared/measurements.ts`: limits and `bpProblem` / `urineProblem` (shared by form and API).
- `/api/measurements` POST + DELETE; BP with `dose` inserts the measurement and the dose record in one D1 batch, so a duplicate dose leaves no orphan reading.
- `/api/today` gains `bp`, `urine`, `urineTotalMl`; a BP dose's record carries `reading`.
- Today screen: BP check rows show "Record reading"; two sections under the doses: Blood pressure and Urine with total, entries, add and remove. Sheets for BP (three numeric fields + time) and urine (quick volumes 100–400 mL + custom + time).

## 2. Task groups
### TG-41 — Rules + schema [satisfies: FR-301, FR-302, FR-308, FR-309]
- [x] limits, problems, migration
### TG-42 — API [satisfies: FR-301–FR-307, FR-310]
- [x] POST/DELETE, today payload, dose link, notify
### TG-43 — Screen [satisfies: FR-303–FR-306, NFR-301, NFR-302]
- [x] sections, sheets, Record reading
### TG-44 — Tests [all]
- [x] unit, API, e2e
