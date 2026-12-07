# Plan — 006-telegram

> Status: approved under D-013, 2026-12-06

## 1. Approach
- `src/worker/lib/telegram.ts`: `sendTelegram` (sendMessage, 3 tries), `recentGroups` (getUpdates, groups only).
- All network calls go through `lib/outbound.ts` so tests can stand in for Telegram.
- Alerts screen section: steps, Find my group, Use this group, Disconnect, last error.

## 2. Task groups
### TG-61 — Client + routes [satisfies: FR-501–FR-505, NFR-501]
- [x] telegram.ts, routes, error recorded
### TG-62 — Screen [satisfies: FR-501, FR-502, FR-504]
- [x] Alerts screen section
### TG-63 — Tests
- [x] API with stand-in Telegram
