# Plan — 003-today

> Status: approved under D-013, 2026-12-06

## 1. Approach
- `src/shared/today.ts` (pure): `doseState(at, record, now)` and `band(doses)`; uses `dosesOn` per item.
- `src/worker/lib/today.ts`: loads all items + versions + today's live records, builds the Dose list. Used by `/api/today` and later by the cron sweep (005).
- `dose_record` table, partial unique index for one live record per dose.
- Live sync: Durable Object `CircleHub` (hibernating WebSockets). `/api/live` checks the session, then forwards the upgrade to the hub. Every write route calls `notify(env)` which posts to the hub; the hub broadcasts `{"type":"changed"}`. Schedule writes notify too.
- Web: `useLive()` hook opens the socket, refetch on message, fallback polling every 30 s while closed, exponential reconnect.
- Today screen: band, rows (time column, name, chip), action buttons in row; Skip and "Given at another time" in a sheet.

## 2. Files
migrations/0003_today.sql · src/shared/today.ts · src/worker/lib/today.ts · src/worker/lib/hub.ts (DO + notify) · src/worker/routes/today.ts · src/worker/index.ts (export DO, /api/live) · wrangler.jsonc (DO binding + migration) · src/web/live.ts · src/web/screens/Today.tsx · tests/unit/today.test.ts · tests/api/today.test.ts · tests/e2e/today.spec.ts

## 3. Task groups
### TG-31 — Rules [satisfies: FR-202, FR-207, CON-201]
- [x] doseState, band, ordering
### TG-32 — Records API [satisfies: FR-201, FR-203–FR-206, FR-211, FR-212, CON-202]
- [x] migration, /api/today, /api/doses, undo, race safety
### TG-33 — Live sync [satisfies: FR-208, FR-209, NFR-202]
- [x] CircleHub DO, /api/live, notify on every write, client hook with fallback
### TG-34 — Screen [satisfies: FR-201–FR-207, FR-210, FR-211, FR-213, NFR-201, NFR-203]
- [x] band, rows, chips, Given / Skip / Undo, given-at sheet, empty state
### TG-35 — e2e [satisfies: NFR-201–NFR-204]
- [x] two phones, live update timing, axe, throttled load

## 4. Risks
| Risk | Mitigation |
|---|---|
| WebSockets in vitest pool | unit-test hub broadcast via DO stub; e2e covers the real socket |
| Clock skew between phone and server | server sends `now`; client offsets its clock by the difference |
