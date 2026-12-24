# Plan — 015-emergency

> Status: approved, 2026-12-10; moved onto `build-dec23` 2026-12-23

## 1. Approach
- One versioned JSON row per save (`emergency_info`), latest = highest version, like care item versions.
- Shared: `emergency.ts` (type, limits, phone rule; no zod, so the phone does not download it for this) and the `emergencyBody` schema built on it.
- Worker: `routes/emergency.ts` (GET, PUT with version check), medicines from `loadItems` + `versionAt(now)`; notify on save; export adds the table.
- Web: `screens/Emergency.tsx` view + edit in one screen; header button on Today; link on Family; print hides chrome.

## 2. Task groups
### TG-1501 — Data, API [satisfies: FR-1503, FR-1505–FR-1507, FR-1509, FR-1510, NFR-1501]
- [x] migration, schema, route, export
### TG-1502 — Screens [satisfies: FR-1501, FR-1502, FR-1504, FR-1508, NFR-1502]
- [x] view, editor, Today button, Family link
### TG-1503 — Tests
- [x] unit, API, e2e
