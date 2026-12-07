# Plan — 012-custom

> Status: approved, 2026-12-06

## 1. Approach
- Migration 0006: rebuild `care_item` and `measurement` with the new CHECKs (rowids kept, deferred foreign keys), add `care_item_version.unit`.
- Shared: kind `custom` ("Other"), `unit` on versions and items, `valueProblem`, `entryText`; schemas accept `unit`, empty times for custom, and the custom entry.
- Worker: schedule stores units and allows untimed custom items; entries reuse the measurement route (the BP-check pattern links a dose); Today/day bodies add `logs`; the day log, report, trends and export read custom entries.
- Web: "Other" in the form with Unit and optional times; Schedule shows "Anytime"; Today and the day view get a value sheet and a section per untimed item; Trends, report and export show custom items.

## 2. Task groups
### TG-1201 — Data [satisfies: FR-1101, FR-1107, NFR-1101]
- [x] migration, shared types and rules
### TG-1202 — API [satisfies: FR-1101–FR-1106]
- [x] schedule, entries, Today, history
### TG-1203 — Screens [satisfies: FR-1101–FR-1106, NFR-1102]
- [x] form, Schedule, Today, day view
### TG-1204 — Trends, report, export [satisfies: FR-1108–FR-1111]
- [x] charts, report section, custom.csv
### TG-1205 — Tests
- [x] unit, API, e2e
