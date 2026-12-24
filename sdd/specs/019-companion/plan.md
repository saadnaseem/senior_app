# Plan — 019-companion

> Status: built 2026-12-24 but for TG-1904, TG-1905 and the pilot (TG-1906)

## 1. Approach
- **Our server sits in the middle.** Phone ↔ our Worker (one Durable Object per circle, the CircleHub class under another name, so no new class migration) ↔ Google's live voice. The key, the instructions and the chart lookups stay on our side, and our code sees the words, which FR-1931 needs. The other way, the phone talking straight to Google with a short-lived token, is simpler, but alarms and rules would then depend on the phone.
- **Tools, not a pasted record.** `today`, `schedule`, `readings`, `emergency_info`, `clock` (read only) and `raise_alarm`. No tool writes to the chart. The same readers the app's screens use.
- **Alarm in code.** One function, called by the button, the model or the phrase check; stored first, then sent through the existing courier (`lib/alerts.ts`), repeated by the existing minute timer until answered.
- **Sound:** 16 kHz PCM up, 24 kHz down. The recorder of 017 makes finished files, so this needs new sound code and an iPhone check.
- **Limits:** Google closes a connection after 120 s without input and ends plain audio at 15 min unless compression is on; ours end first or turn it on.

## 2. Task groups
- **TG-1900 Trial, made-up person, test app.** Real iPhone and Android: sound both ways, interruption, delay, cost, the danger and chart phrases. Stop here if NFR-1901 or NFR-1902 fails.
- **TG-1901 Alarm without AI:** Get help, repeat, I'm on it. Useful alone, so it can ship first.
- **TG-1902 Server:** conversation object, tools, limits, switch. Migration 0026 (next free number then).
- **TG-1903 Screens:** mock to the owner first (DESIGN.md has none of this), then build.
- **TG-1904 Dad's phone:** code, one screen, switch off (shared with 017 phase C).
- **TG-1905 Memory** (FR-1941), last.
- **TG-1906 Pilot:** family on the test app for a week; then Dad with someone beside him; then alone.

## 3. Tests
| Level | What |
|---|---|
| Unit | danger phrases and near misses ("my chest of drawers"), silence and length limits, clock |
| API | off, switched-off phone, no secret in any tool answer, alarm repeat and stop, alarm when Google is down |
| Screen | fake voice server: talk, silence ending, dropped line, Get help, axe, Largest |
| Real models | `npm run eval:companion`: 60 chart, 20 advice, 40 danger, 50 ordinary conversations; by hand, not in the gate |
| Real phones | iPhone and Android, television on, soft voice, locked phone |
