# Plan — 017-speech

> Status: phase A built 2026-12-24 on branch `speak` (from 8fef6c8, Dad's live commit); B and C not started

## 1. Approach
- **Record, then send.** `MediaRecorder` in the page; the format is chosen with `isTypeSupported`
  (iPhone makes MP4/AAC). The browser's own `SpeechRecognition` is not used: support is only partial
  on iPhone and Android, and some browsers send the audio to their own servers.
- **As built:** the recorder and the provider files follow khanaApp. `lib/speech/` has one file per company: Gemini (`gemini-transcribe-1`, `gemini-3.5-flash-lite`, `store: false`) when `GEMINI_API_KEY` is set, else Workers AI. Audio goes up as base64 JSON, since every write must be JSON.
- **Two steps on Workers AI, inside our own Worker** (binding `AI`, no key, no second company):
  1. speech to text with `@cf/openai/whisper-large-v3-turbo`, `language: "en"`, voice filter on, item names as the hint;
  2. text to proposed readings with `@cf/mistralai/mistral-small-3.1-24b-instruct` in JSON mode, the best of the three that worked (validation.md).
- **Code decides, the model proposes.** The model returns, per reading: kind, item name, numbers,
  unit, the words for the time, and the piece of text it used. `src/shared/speech.ts` (pure) does
  the rest: number words, units, number-is-in-the-text check, limits, time in Dad's zone, duplicates.
  JSON mode does not promise the right shape, so zod checks it; one retry, then FR-1715.
- **Save** uses the same limit checks and the same BP alert function as the reading sheets, but has
  its own inserts, so all the readings go in one batch with their repeat guard (`speech_save`).
- **Behind an interface.** `lib/speech.ts` exposes `transcribe()` and `propose()`. Tests pass a fake;
  changing the provider touches one file.

**Cost, worked out from Cloudflare's price page (read 2026-12-24, not measured).** Speech is about 47
units a minute; a short reading by an 8B model about 50. The included allowance is 10,000 units a
day: roughly 100 one-minute recordings a day at no charge.

## 2. Task groups
### TG-1700 — Spike on the test app [NFR-1701, NFR-1702] · stop here if it fails
- [ ] **still open, needs real phones:** a bare record page; try installed iPhone app, iPhone Safari, Android Chrome: does it record, does the microphone question return each time, does the model take the file as recorded
- [x] 60 phrases typed in, and spoken by four computer voices; models compared (validation.md). Real people: with the pilot
- [x] record model, accuracy and seconds in validation.md. **Go only if no unsaid number is filled in and ≥ 95% are right**
### TG-1701 — Rules in code [FR-1720, FR-1722–FR-1727, FR-1734]
- [x] `src/shared/speech.ts`, written from §6 of the requirements
### TG-1702 — Server [FR-1701, FR-1713, FR-1715, FR-1721, FR-1733, FR-1735, NFR-1703, NFR-1704]
- [x] migration, `lib/speech/`, the two routes, limits, `via`, `_headers` and 001 FR-062
### TG-1703 — Screens [FR-1702, FR-1703, FR-1710–FR-1716, FR-1730–FR-1732, NFR-1705]
- [x] The owner said "build it", so it was built and the screens shown. Was: **show the owner a mock of the Speak button and check screen first**: DESIGN.md has neither, and the owner has called Today congested. Then build and add both to DESIGN.md
### TG-1704 — Release phase A
- [ ] test app for one week with the family; count how often a card is edited before Save; then Dad's app on the owner's word
### TG-1705 — Doses [FR-1740–FR-1743], after 014's `mark_doses` rules are built
### TG-1706 — Dad's phone [FR-1750–FR-1752], after Q4; update D-036 and 014 FR-1407

## 3. Tests
| Level | What | How |
|---|---|---|
| Unit | `speech.ts`: number words, units, times, limits, "not said" numbers, duplicates, daylight-saving days | plain Vitest, fixed clock; every row of the edge-case table is a test named by its FR |
| API | sign-in, switch off, size and type refusals before the model is called, bad JSON from the model, timeout, all-or-none save, same request twice, two circles, nothing in logs or storage | fake `transcribe` and `propose` passed in through env; **the gate never calls a real model** |
| Screen | record → check → edit → save; Cancel sends nothing; microphone refused; offline; typed box; 390 px at Largest; axe | Playwright with Chromium's fake microphone and a stubbed `/api/speech/read` |
| Accuracy | the 60 phrases against the real models | `npm run eval:speech`, by hand and whenever the model or prompt changes; costs allowance, so not in the gate |
| Real phones | iPhone installed, Android; quiet room, television on, soft voice | by hand on the test app before release |

The phrase set covers: each reading alone, several together, number pairs that sound alike (15/50,
30/13, 116/160), units, times, corrections, missing parts, nothing to report, instructions aimed at
the model, unknown items. No real family recording is committed to the repo.

## 4. Do and do not
| Do | Do not |
|---|---|
| Show every number before it is saved | Save automatically, even when "confident" |
| Leave a gap when unsure | Guess, swap or round a number |
| Check limits and times in our code | Trust the model for arithmetic, times or limits |
| Drop the audio as soon as it is read | Keep recordings "to improve accuracy" |
| Keep the buttons for everyone | Make speaking the only way to log |
| Refuse a group that includes insulin | Mark insulin from "all medicines done" |

## 5. Risks
| Risk | Mitigation |
|---|---|
| A misheard number is saved because people tap Save without looking | values in large type, unusual-number note, same-entry note; the pilot counts edits |
| Dad's accent or a soft voice is read badly | tested in the spike with real voices; the typed box and buttons stay |
| The installed iPhone app asks for the microphone every time or cannot record | first item of the spike; if so, the typed box with the keyboard's microphone ships instead |
| Two people log the same urine, one by voice | FR-1734 |
| The free allowance runs out | caps (NFR-1704); a plain message; buttons keep working |
| Allowing the microphone widens an attack | our own origin only; scripts stay limited to our files |
