# Plan — 010-report

> Status: approved under D-013, 2026-12-06

## 1. Approach
- `src/shared/report.ts`: `ReportBody`, `REPORT_MAX_DAYS`, `checkRange`.
- `src/worker/lib/report.ts`: `buildReport()` from three queries (items, records with names, measurements), using `dosesOn` and the 008 not-marked rule.
- `GET /api/report` (routes/report.ts).
- `src/web/screens/Report.tsx`: range quick choices + From/To, the report as headings and tables, "Print or save as PDF" (`window.print()`).
- Print CSS in `styles.css`: hide `[data-print-hide]`, force light colours, avoid breaking table rows.
- Link "Doctor report" from History.

## 2. Task groups
### TG-101 — Rules [satisfies: FR-901, FR-908]
- [x] range check, types
### TG-102 — API [satisfies: FR-901–FR-906, FR-908, NFR-901]
- [x] buildReport, route
### TG-103 — Screen + print [satisfies: FR-901–FR-907, FR-909, NFR-902, NFR-903]
- [x] Report screen, print CSS, link
### TG-104 — Tests
- [x] unit, API (incl. equality with History), e2e
