# Plan — 002-schedule

> Status: approved · Approved by: owner, 2026-12-06 · Last updated: 2026-12-06
> The **how**. Every task group names the requirements it satisfies.

## 1. Approach
A care item is an identity row (`care_item`) plus append-only versions (`care_item_version`). Each
version carries the full state (name, dose text, label, times) and an `effective_from` instant. The
current schedule is the latest version of each non-stopped item. A dose on care day D at local time
t is governed by the version whose `effective_from` is the latest one ≤ the dose's UTC instant;
that rule (FR-109) lives in a pure shared function so feature 003 reuses it unchanged.

Time-zone maths goes into one shared module, `src/shared/tz.ts`, built on `Intl.DateTimeFormat`
(available in Workers and browsers; no library). It converts (care date, HH:MM, zone) → UTC instant
with the DST rules of FR-113, and UTC → local date/time in any zone.

The FR-110 warning is computed on the phone by a pure shared function `dropsToday(oldTimes,
newTimes, nowUtc, zone)`, so no extra endpoint. The server still applies the same rule, so a stale
phone cannot corrupt history.

Optimistic concurrency: every write carries the version the phone saw; the API inserts the next
version only if that is still the latest (unique `(item_id, version)` makes concurrent writers
collide, second gets `schedule_conflict`).

UI: a third tab, Schedule (DESIGN.md already specifies three tabs). The list is a timetable, one
row per (item, time). Add and edit share one full screen (not a sheet: it has several fields).
Stop uses the existing Sheet with a red button naming the item.

## 2. Constitution compliance
- Tech stack: Workers + Hono + D1 + React, no new dependency. ✅
- D-009: any member writes; every change is a version with `changed_by`. ✅
- D-010 / CON-101: one shared tz module, tested against a case table. ✅
- "Record, don't advise" (CON-103): dose text is free text, nothing validated medically. ✅
- DESIGN.md: rows ≥ 72 px, mono times, words on every control, colour only for status (none here). ✅

## 3. Files to touch
| File | Change |
|---|---|
| `migrations/0002_schedule.sql` | new: `care_item`, `care_item_version` |
| `src/shared/tz.ts` | new: `localToUtc`, `utcToLocal`, `careDate`, `isValidHHMM` |
| `src/shared/schedule.ts` | new: `versionAt`, `dropsToday`, `sortRows`, `diffVersions`, limits |
| `src/shared/schemas.ts` | add `newItemBody`, `editItemBody`, `stopItemBody` |
| `src/shared/errors.ts`, `types.ts` | new codes and types |
| `src/worker/routes/schedule.ts` | new: list, add, edit, stop, changes |
| `src/worker/index.ts` | mount `/api/schedule` |
| `src/web/screens/Schedule.tsx` | new: timetable list, empty state |
| `src/web/screens/ItemForm.tsx` | new: add / edit form, stop sheet, FR-110 warning |
| `src/web/screens/Changes.tsx` | new: recent changes list |
| `src/web/components/Screen.tsx` | three tabs |
| `src/web/App.tsx`, `router.ts` | routes `/schedule`, `/schedule/new`, `/schedule/:id`, `/schedule/changes` |
| `tests/unit/tz.test.ts`, `tests/unit/schedule.test.ts` | new |
| `tests/api/schedule.test.ts` | new |
| `tests/e2e/schedule.spec.ts` | new |

## 4. Data & contract changes
```sql
CREATE TABLE care_item (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circle(id),
  kind TEXT NOT NULL CHECK (kind IN ('insulin','medicine','bp')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES member(id),
  stopped_at TEXT
);
CREATE TABLE care_item_version (
  item_id TEXT NOT NULL REFERENCES care_item(id),
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  dose_text TEXT,
  usual_by TEXT,
  times TEXT NOT NULL,            -- JSON array of "HH:MM", sorted; [] for a stop
  effective_from TEXT NOT NULL,   -- UTC ISO
  changed_by TEXT NOT NULL REFERENCES member(id),
  change TEXT NOT NULL CHECK (change IN ('add','edit','stop')),
  PRIMARY KEY (item_id, version)
);
CREATE INDEX care_item_version_recent ON care_item_version(effective_from DESC);
```
Forward-only migration; no existing data affected. API contract as requirements §7.

## 5. Task groups

### TG-11 — Time-zone layer   [size: M]   [satisfies: FR-112, FR-113, NFR-102, CON-101]
- [x] `tz.ts` with `localToUtc(date, hhmm, zone)` handling gap (shift to first valid instant) and overlap (first instant).
- [x] `utcToLocal(iso, zone)` → `{date, hhmm}`; `careDate(iso, zone)`.
- [x] Case table: America/New_York, Asia/Karachi (no DST), Europe/London; both DST days; 00:00 and 23:59.

### TG-12 — Schedule rules   [size: S]   [satisfies: FR-101, FR-109, FR-110, FR-107]
- [x] `versionAt(versions, instant)`; `dropsToday(oldTimes, newTimes, now, zone)`.
- [x] `sortRows` (time, then insulin/medicine/bp, then name); `diffVersions` for the change log.

### TG-13 — Schema and API   [size: M]   [satisfies: FR-102, FR-103, FR-105, FR-106, FR-107, FR-108, FR-111, FR-114, FR-116, CON-102]
- [x] Migration 0002.
- [x] zod bodies: name 1–40 (reuse name trimming), times 1–6 distinct HH:MM, dose ≤ 60, label ≤ 30.
- [x] Routes; versioned insert with conflict detection; stop = version with `change='stop'` + `stopped_at`.
- [x] `/changes`: latest 50 versions joined to member names (removed members included).

### TG-14 — Screens   [size: L]   [satisfies: FR-101, FR-104, FR-106, FR-108, FR-110, FR-111, FR-112, FR-115, NFR-101, NFR-103]
- [x] Three tabs. Schedule timetable with your-time column when zones differ; empty state.
- [x] Item form: type choice (three large radio rows), name pre-fill, times list with add/remove, optional fields, save.
- [x] Warning message before save when `dropsToday` is non-empty; conflict message with refreshed values.
- [x] Stop sheet "Stop {name}". Recent changes screen.
- [x] Refetch on window focus.

### TG-15 — End-to-end   [size: S]   [satisfies: NFR-101, NFR-103, NFR-104]
- [x] e2e: add insulin 08:00 + 20:00 on one phone, see it on a second, edit, stop, recent changes; axe on each screen.
- [x] Perf + bundle size re-measured.

## 6. Coverage check
| Requirement | Task groups |
|---|---|
| FR-101 | TG-12, TG-14 |
| FR-102, FR-103 | TG-13 |
| FR-104 | TG-14 |
| FR-105 | TG-13 |
| FR-106 | TG-13, TG-14 |
| FR-107 | TG-12, TG-13 |
| FR-108 | TG-13, TG-14 |
| FR-109 | TG-12 |
| FR-110 | TG-12, TG-14 |
| FR-111 | TG-13, TG-14 |
| FR-112 | TG-11, TG-14 |
| FR-113 | TG-11 |
| FR-114, FR-116 | TG-13 |
| FR-115 | TG-14 |
| NFR-101 | TG-14, TG-15 |
| NFR-102 | TG-11 |
| NFR-103 | TG-14, TG-15 |
| NFR-104 | TG-15 |
| CON-101 | TG-11 |
| CON-102 | TG-13 |
| CON-103 | review |

## 7. Parallelization
TG-11 and TG-13's migration can go together; TG-12 needs TG-11; screens need the API. Small enough to build in sequence.

## 8. Risks
| Risk | Likelihood | Mitigation |
|---|---|---|
| `Intl` gap/overlap handling differs between runtimes | M | Tests run in workerd (vitest plugin) and the same module is exercised in Chrome by e2e |
| Native `<input type="time">` shows 12 h or 24 h depending on the phone | H | Store HH:MM; display through one formatter using the phone's locale |
| Warning logic and server disagree | L | One shared function used by both |

## 9. Rollout
Migration is additive. No feature flag: the Schedule tab simply appears. Today stays a placeholder until 003.

## 10. Deviations found while building
- e2e is split into two Playwright projects: `schedule` depends on `circle` (join.spec.ts), which leaves the signed-in owner and current link + PIN in `.wrangler/e2e/` for it. One database per run, so they cannot be independent.
- Versions are protected by SQLite triggers that refuse UPDATE and DELETE, so CON-102 holds even for hand-written SQL.
- An edit that changes nothing adds no version (keeps the change log meaningful).
- `formatHHMM` and `phoneZone` live in `src/shared/tz.ts` with the rest of the time code (OS-11).
- Today placeholder now points to the Schedule.
- (During 003) FR-110 widened: any change to today's remaining doses asks "Start now" / "Start tomorrow". `startsTomorrow` sets `effective_from` to Dad's next midnight. Versions gained `saved_at` (migration 0003) so Recent changes shows when a change was made, not when it starts.
- (Batch 7, improvements IMP-034) FR-140: doses use `doseInstant`, which keeps spring-forward gap times distinct inside the 30 s before the jump; `localToUtc` keeps FR-113 for day bounds, given-at times and viewer times. Records stay keyed by item + instant, so no migration was needed; an instant with milliseconds (e.g. `06:59:37.500Z`) is stored and compared as its ISO string like any other.
- (Batch 7, improvements IMP-026) FR-141: `tz.ts` caches each care date's offset (one Intl call per new day, exact search only near a DST change) and a per-day `dayClock`; `dosesOn` parses effective-froms once and skips versions that cannot be in force that day. `schedule-fast.test.ts` keeps the pre-change functions as a reference and checks the answers are identical.
- (2026-12-23, IMP-285) `editMoves` is the one rule for what a "Start now" edit does to today's doses; `dosesOn` (every list and the alert sweep) and `movesToday` (the question) both use it. A new time nearest to a removed time still ahead belongs to that dose: before, 8:00 AM given with 8:00 AM and 8:00 PM changed to 9:00 PM took tonight's dose off the list.
- (2026-12-23, review of IMP-285) `editMoves` pairs in the order of the day (`matchTimes`), not by nearest time, and not across a kept time. The pairing does not look at which doses are marked, except on a tie, so marking or undoing a dose later rarely changes who owns a new time.
- (2026-12-23, IMP-284) `startsNow` is a new field, not a new meaning of `startsTomorrow: false`, because phones with the older app send false without having asked.
- (2026-12-23, IMP-287) Migration 0017 adds `care_item_version.high_alert` (null = nobody set it), so no existing row changes.
