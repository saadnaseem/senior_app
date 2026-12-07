# Plan — 011-export

> Status: approved, 2026-12-06

## 1. Approach
- `src/shared/export.ts`: `ExportBody`; `csv()` (RFC 4180, BOM, formula guard); `exportFiles(body, now)` builds the CSVs, README and JSON using `dosesOn` and the 008 not-marked rule; `crc32()` and `zip()` (stored method, UTF-8 names).
- `src/worker/routes/export.ts`: GET /api/export from three queries (items with versions, all dose records, all readings), names joined in; nothing secret selected.
- `src/web/screens/Export.tsx`: what you get, privacy note, "Download all data" (fetch JSON, build ZIP on the phone, save via a Blob link). Linked from History.

## 2. Task groups
### TG-1101 — Files [satisfies: FR-1002, FR-1003, FR-1004, FR-1005, FR-1006, NFR-1002]
- [x] csv, exportFiles, crc32, zip
### TG-1102 — API [satisfies: FR-1007, FR-1008, NFR-1001]
- [x] route, three queries
### TG-1103 — Screen [satisfies: FR-1001, FR-1009, NFR-1003]
- [x] Export screen, History link
### TG-1104 — Tests
- [x] unit, API, e2e download
