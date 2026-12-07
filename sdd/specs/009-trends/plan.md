# Plan — 009-trends

> Status: approved under D-013, 2026-12-06

## 1. Approach
- `src/shared/trends.ts`: pure maths: `bpStats`, `urineStats`, `doseStats`, `niceTicks`.
- `summaries()` in `lib/history.ts` takes a day count, so trends reuse the 008 day summaries.
- `GET /api/trends` (routes/trends.ts): summaries for the range + live BP readings in it.
- `src/web/components/Chart.tsx`: one small SVG kit: axis with clean ticks, hairline grid, bars (≤ 24 px, 4 px rounded top, 2 px gap), range marks for BP (4 px bar with 8 px end dots and a surface ring), tap targets the full slot, a readout line, a table toggle.
- `src/web/screens/Trends.tsx`: range buttons, three sections. Linked from History ("See trends").
- Ink for every mark (D-019).

## 2. Task groups
### TG-91 — Maths [satisfies: FR-802–FR-804]
- [x] stats, ticks
### TG-92 — API [satisfies: FR-801, NFR-801]
- [x] trends route
### TG-93 — Screen [satisfies: FR-801–FR-808, NFR-802, NFR-803]
- [x] chart kit, Trends screen, link
### TG-94 — Tests
- [x] unit, API, e2e
