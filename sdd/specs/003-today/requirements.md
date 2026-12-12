# Requirements — 003-today

> Status: approved · Approved under the owner's standing instruction (D-013), 2026-12-06
> The **what & why**.

## 1. Summary
The Today screen turns the schedule (002) into today's checklist. Each dose shows as later, due,
overdue, given or skipped, with who and when. One tap marks it given; Skip records that it was not
given and why; Undo reverses a mistake. A status band at the top says in one sentence whether Dad is
OK. Every phone sees a change within 3 seconds.

## 2. Links
JTBD 1–2; principle "I can see in one second if Dad is OK"; D-005, D-014, D-015, D-017. Roadmap Phase 1, feature 003. Needs 002.

## 3. Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-201 | WHILE signed in, THE system SHALL show today's doses (care day in Dad's zone) in time order, each with time, item name, dose text and status. | must |
| FR-202 | THE system SHALL give each dose one status: *later* before its time, *due* from its time until 30 minutes after, *overdue* after that, or *given* / *skipped* once recorded. | must |
| FR-203 | WHEN a member taps "Given" on an open dose, THE system SHALL record it as given by that member at that moment and show "Given · {name} · {time}". | must |
| FR-204 | WHEN a member taps "Skip", THE system SHALL ask for a reason (≤ 80 chars) and record the dose as skipped with who, when and why. *(Audit 2026-12-10 R4, IMP-128: the reason is required; "Skip this dose" stays disabled until a quick reason is picked or text is typed, so a mis-tap and a decision never look the same. The server still accepts a skip without one, from phones on an older app, and the report shows it as "No reason given".)* | must |
| FR-205 | WHEN a member taps "Undo" on a given or skipped dose recorded today, THE system SHALL reopen the dose, keeping the undone record for history. (008 FR-706 widens this to the 30-day window.) | must |
| FR-206 | IF a dose was already recorded by someone else THEN THE system SHALL refuse a second record and show who recorded it and when, in a message that says the tap was not saved and stays on screen after the list refreshes (improvements IMP-061). | must |
| FR-207 | THE system SHALL show a full-width status band: red naming the overdue dose(s); else amber naming the due dose(s); else green with a check ("All done so far today" with the next dose, or "All done for today") only when at least one dose was given and none was skipped; otherwise a neutral band with no check: "Nothing scheduled today", "Nothing due yet" with the next dose, or "Done so far · N skipped" / "Done for today · N skipped" (improvements IMP-004). *(Audit 2026-12-10, IMP-127: the green and neutral sentences name what was given, and never say "Done" or "All" when nothing was: all given → "All given today" / "All given so far today"; some skipped → "{g} of {n} given · {s} skipped" (n = doses marked so far; "So far {g} of {n} given · {s} skipped" while doses are still to come); none given → "No doses given today · {s} skipped" / "No doses given yet · {s} skipped". The colour of a skipped-only day waits for the owner's decision.)* | must |
| FR-208 | WHEN any member records or undoes a dose, every open Today screen SHALL show the change within 3 seconds without a reload. | must |
| FR-209 | IF the live connection drops THEN THE system SHALL refetch every 30 seconds until it reconnects, and refetch on reconnect, when the app returns to the foreground and when the phone comes back online. | must |
| FR-210 | WHILE the viewer's zone differs from Dad's, THE system SHALL show the viewer's time next to each dose time. | should |
| FR-211 | WHEN a member taps "Given", THE system SHALL let them adjust the time it was given (default now, not in the future, not before the care day). | should |
| FR-212 | THE system SHALL refuse records for doses that are not on that day's schedule. | must |
| FR-213 | WHILE the schedule is empty, Today SHALL say so and link to the Schedule. | should |
| FR-214 | WHILE Today is open and visible, THE system SHALL refetch it at least once a minute even when the live connection looks up, and at once when Dad's care day changes, so a silently dropped connection or midnight never leaves an old list on screen (improvements IMP-062). | must |
| FR-215 | WHILE a screen's data has not arrived, THE screen SHALL say "Loading…" in words (not an empty list or a spinner alone); IF loading failed, it SHALL show the error and a "Try again" button. Applies to Today, day pages, Schedule, History, Trends, Report, Family, Alerts and Recent changes (improvements IMP-008). | must |
| FR-216 | WHEN a member changes the time of a dose already marked given, THE system SHALL do it in one step (`POST /api/doses/:id/time {givenAt}`): the old record is kept as undone and a new given record with the new time replaces it, or nothing changes at all. The day log SHALL show one "Changed the time of … from A to B" line, not an undo and a new mark. (improvements IMP-023) | must |
| FR-217 | WHILE a dose from yesterday is within the 2-hour alert window (005), Today SHALL list it under "Still open from yesterday" above today's doses, with the usual buttons, and the status band SHALL count it; marking it there records it on yesterday's date. This closes the gap where an unmarked 23:30 dose left Today at midnight while its alerts went on. (improvements IMP-022) | must |
| FR-218 | WHEN a member taps "Given" 15 or more minutes before a dose's time, THE system SHALL first ask in a sheet ("Evening pills 8:00 PM is not due for 20 minutes" · "Yes, given now" · Cancel); WHEN it is 60 or more minutes after, it SHALL ask "… was due 1 hour 5 minutes ago" with "Given just now", "Pick the time it was given" and Cancel. Closer than that, Given marks at once. (improvements IMP-012) *(Audit 2026-12-10: a Given record this far from its time SHALL say so on its row after the time, "Omar · 9:05 PM · 1 hour 5 minutes late".)* | must |
| FR-219 | WHEN a person changes a field that shows an error, THE error under it SHALL go away; the next submit shows whatever is still wrong. Applies to every form field (improvements IMP-019). *(Daily review 2026-12-10: Add and Edit item did not clear them; they now do, field by field.)* | should |
| FR-220 | WHILE the phone is offline, or the last request could not reach the server, every screen SHALL show at the top "No connection. Nothing you tap will be saved until it is back.", and SHALL clear it when the phone is back online and a request succeeds. (improvements IMP-063) | must |
| FR-250 | WHEN a form is submitted and a field shows an error, THE system SHALL move focus to the first field with an error (top to bottom), so the person and their screen reader land on what to fix. Applies to Add/Edit item, the reading sheets, Change your name, Setup and Join (improvements IMP-045). | should |
| FR-251 | EACH dose status chip SHALL differ by icon and word, not only colour: Given (check), Due now (bell), Overdue / Not marked (warning circle), Later (clock), Skipped (crossed-out circle) (improvements IMP-057). The Overdue / Not marked chip is outlined (2px red border, red text on the row), not solid red, so the solid red band stays the main alarm (IMP-086, review 2026-12-09). | should |
| FR-252 | WHILE a member has not dismissed it, and for their first 5 visits to Today on this phone, Today SHALL show a short "How this works" card (tap Given, Skip or Undo; everyone sees the change; Help is on the Family screen) with a "Got it" button that hides it for good on this phone (improvements IMP-030). | could |
| FR-253 | (improvements IMP-078, review 2026-12-09) Each tab in the bottom tab bar SHALL show a 24px icon above its word (Today, History, Schedule, Family) in the same 64px bar; the current tab has `aria-current="page"`, a filled icon and the accent rule. Icons accompany words, never replace them. | should |
| FR-254 | (improvements IMP-081, review 2026-12-09; moved by FR-264) Today SHALL show a "Log a reading" row after the doses: one 56px button per reading kind (Blood pressure, Urine, then each Other item with a unit or without times; a timed item with a unit, such as Blood sugar at 8 AM, is listed too, so a reading between its times is its own entry — audit 2026-12-10), each opening the reading's Add sheet (Today's sections have no Add buttons of their own, FR-266). | should |
| FR-255 | (improvements IMP-084, review 2026-12-09) EVERY limited text field (item name, dose, usually by, unit, notes, skip reason, member and recipient names) SHALL show a live count under it ("12/40") and SHALL stop typing at the limit (`maxlength`), so text is never refused after it was typed. | should |
| FR-256 | (improvements IMP-094) WHEN Given, Done or Skip is tapped THEN the row SHALL change at once to its new chip with "Saving…" in place of who and when, and its buttons SHALL be gone until the server answers; the status band changes only with the server's answer. IF the save fails THEN the row SHALL go back to how it was and the error SHALL show (FR-206: who already recorded it). Nothing on another phone changes before the save is confirmed. | must |
| FR-257 | (improvements IMP-096, D-025) Each row on Today SHALL show a kind tag next to the name: an icon only, with no visible word (D-027: the word repeated the name, as in "Insulin Insulin"); the kind's name is read out to screen readers. Medicine (pill, purple), Insulin (syringe, magenta) and Exercise (walking figure, cyan) are on their own pale tint; BP check and Other are outlined in muted. Kind colours SHALL never be green, amber, red or the accent blue, and SHALL never stand for a status. Every tag meets 4.5:1 in light and dark. | must |
| FR-258 | (review 2026-12-09 finding 1) WHEN an entry was marked and then undone, and the dose is open again, ITS row on Today SHALL say "Ayesha marked this given at 2:56 AM; Saad undid it at 3:01 AM. Check before giving." (the latest undone entry), and tapping Given SHALL ask first, naming both. Undo SHALL ask first, naming who recorded it and when, WHEN the entry is someone else's or more than 5 minutes old; one's own entry within 5 minutes undoes in one tap. *(Daily review 2026-12-10: the note sits in an amber box, the due tint with a 6px amber rule and the warning icon, so it is never read as a caption.)* | must |
| FR-259 | (review finding 2) A dose from yesterday that was never marked SHALL stay on Today, chip "Not marked", for the whole of today (after its alert window too) until someone marks it Given (with its time) or Skipped; it no longer rings (no Snooze or End). The band SHALL add a line "Not marked yesterday: Insulin 9:00 PM" and SHALL NOT be green while one stays. Alerts still stop after 2 hours (005). | must |
| FR-260 | (review finding 5) WHEN an item's time was changed to start now after its earlier time was already given today, THE open dose at the new time SHALL say "Already given today at 2:56 AM by Saad (the 1:00 AM dose, before its time changed)", and Given SHALL ask first ("Yes, a second dose"). | must |
| FR-261 | (review finding 7) WHEN something is overdue and something else is due now, THE band's second line SHALL name what is due ("Also due now: Insulin 2:40 AM"). | must |
| FR-262 | (review finding 9) Record reading on a BP check 15 minutes or more before its time SHALL ask first, like Given (FR-218). Undoing a check completed by a reading SHALL remove that reading too (kept, marked removed), and the sheet says so. A done BP check or Other item shows the chip "Done", not "Given". | should |
| FR-263 | (review finding 6) WHEN no phone has alerts on and no Telegram group is connected, Today SHALL say to every member "Nobody will be alerted if Dad's doses are late." with Turn on alerts, in place of "Alerts are off on this phone". *(Audit 2026-12-10: this card SHALL come straight after the status band, before the doses; "Alerts are off on this phone" stays after the doses, FR-264.)* *(Daily review 2026-12-10: Turn on alerts is a filled 48px button on both cards, the same control as on Alerts.)* | must |
| FR-264 | (review finding 3) Today SHALL list the doses straight under the header: what needs doing now first (overdue, then due), then the rest in time order. Yesterday's section comes first only while one of its doses still rings. The Alerts, How this works and Log a reading cards follow the doses. A row's buttons use the row's full width (Given, Skip, Snooze 10 min, End alarm in two lines on a phone). On a 390 × 844 phone the first overdue dose's Given button SHALL be on the first screen. | must |
| FR-265 | (review smaller notes) WHILE a dose is not due yet (Later), its Given, Done, Record reading or Enter button SHALL be outlined (ghost), so a solid button always means the dose is due now. The early-dose check (FR-212, FR-262) still asks first. | should |
| FR-266 | (review smaller notes) Today SHALL offer one way to add each reading: the "Log a reading" row (FR-254). Today's reading sections SHALL show their entries without their own Add buttons; a History day page keeps them. | should |
| FR-267 | (review smaller notes) In the time column, the viewer's own time ("you 9:00 PM") SHALL use the body font, so it fits on one line on a 390px phone at the default text size. | should |
| FR-268 | (review smaller notes) The tab bar words SHALL be 18px, and at most 20px at the larger text sizes, so at the Largest text size "History", "Schedule" and "Family" do not touch. | could |
| FR-269 | (audit 2026-12-10 R1, IMP-126) WHEN a dose from last night is still open (FR-217) after midnight, THE band SHALL NOT count it among today's overdue doses; it SHALL name it with its day ("Night insulin 11:00 PM last night"), in the headline only when nothing of today's is overdue ("Night insulin 11:00 PM last night is overdue", "2 overdue from last night: …"), otherwise on its own line ("From last night: Night insulin 11:00 PM last night is overdue"). "Also due now" and "Due now" name last night's doses the same way. | must |
| FR-270 | (daily review 2026-12-10) WHEN a sheet confirms something that undoes, removes, stops, signs out, leaves or lets a phone in, its Cancel SHALL have the first focus, so a stray Enter never confirms it. | must |
| FR-271 | (daily review 2026-12-10) On a marked row, Undo SHALL be at the far end of the row's buttons, at least 16px from Change time. | should |
| FR-272 | (daily review 2026-12-10) A dose row's buttons (Given, Done, Record reading, Enter, Skip, Snooze, End alarm, Change time, Undo) SHALL be at least 112px wide and 48px tall, 12px apart. | should |
| FR-273 | (audit 2026-12-10 R5, IMP-136) WHEN Given is tapped well early (FR-218) on a high-alert item (an Insulin item, or one whose name says insulin), THE check SHALL say "{name} is a high-alert medicine.", who last gave it and when, today or yesterday (or "Not given today or yesterday."), and its dose text, in an amber box; Cancel SHALL be the filled main button and have focus, and "Yes, given now" SHALL be outlined. Other items keep FR-218's sheet. A flag an admin can set on any item is not built. | must |
| FR-274 | (audit 2026-12-10 UX, daily review D10-2, IMP-145) WHILE the window is under 480px tall (a phone on its side, or 300% zoom), the tab bar SHALL scroll with the page instead of staying fixed at the bottom, so it never covers the content. | should |
| FR-240 | WHEN an undo has been saved, THE system SHALL answer with success and the dose as it now stands, even if the dose is no longer on the schedule (its item was stopped, or its time edited away, after it was marked: FR-117 kept it only while it had a record). The dose is then built from the record and the item's versions. A write that succeeded SHALL never be reported as `dose_unknown`. Snooze looks the dose up before it writes, so it already answers without a second lookup. (improvements IMP-037) | must |
| FR-241 | On a spring-forward day each time inside the skipped hour SHALL be its own dose on Today (002 FR-140): marking, snoozing or alerting one SHALL leave the others as they were. (improvements IMP-034) | must |
| FR-221 | WHEN a dose action (Given, Skip, Undo, Change time, Snooze, End alarm) is saved, Today SHALL show the dose as the server returned it at once and free the button, then refresh the rest of the screen in the background; it SHALL NOT wait for that refresh. The server SHALL answer the write before telling other phones (FR-208), and SHALL NOT tell the phone that made the change, which already has it. When two refreshes overlap, only the newest one SHALL be shown. (improvements IMP-065) | must |
| FR-222 | Screens SHALL open fast: (a) at launch on Today, the app SHALL ask for Today's data alongside "who am I", not after it; a refusal of that early read SHALL NOT itself sign the phone out or show "offline", and Today SHALL ask again; (b) Today, History, Schedule and Family SHALL draw their last answer from this session at once (kept in memory only, at most 5 minutes, never on disk) and refresh it straight away; (c) any change saved from this phone SHALL clear those answers, and a read that started before the change SHALL NOT be shared or kept after it; (d) the same read already on its way SHALL be shared, not sent twice; (e) the server SHALL load Today's data in one round of queries. A dose shown from memory that someone else marked meanwhile is corrected by the refresh; a tap on it in that moment is refused with who did it (FR-206). (improvements IMP-067) | must |
| FR-223 | (improvements IMP-072) While the app finds out who is signed in it SHALL show "Loading…", never an empty screen. Today's header SHALL show Dad's date, his current time and his place ("Tuesday, December 8 · 2:15 PM in Karachi"), from the server's clock. | should |
| FR-230 | The band (FR-207) SHALL count yesterday's doses (FR-217) only while they are still open (due or overdue); yesterday's given or skipped doses SHALL NOT make today's band green, add to "skipped", or change its sentence. "Next:" SHALL name the earliest dose still to come by its time, whatever order the list arrives in. (improvements IMP-052) | must |
| FR-231 | The quick skip reasons and the band's screen-reader label SHALL use the circle's recipient name ("Ayesha refused", "How Ayesha is doing today"), never a fixed "Dad". (improvements IMP-051) | must |
| FR-232 | At 390 px the time column of Today and of a past day SHALL fit any time ("12:59 PM") on one line. A dose row completed with a BP reading SHALL show the pulse on its own line under the top/bottom numbers. (improvements IMP-044) | must |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-201 | Marking a dose | ≤ 2 taps from opening the app | e2e |
| NFR-202 | Live update | ≤ 3 s phone to phone | e2e with two contexts |
| NFR-203 | Accessibility | WCAG 2.2 AA; status by colour + icon + word | axe + review |
| NFR-204 | Today loads | usable ≤ 2 s on throttled 4G | CDP throttling |
| NFR-205 | First screen size (IMP-073) | Today's first download holds only Today and sign-in; History, Schedule, Family and a past day load on demand and are fetched quietly once signed in | build output + e2e |
| NFR-206 | Opens on a weak signal (D-023, IMP-073) | the service worker keeps the page and built files; the page comes from the network first, the kept copy if the network fails or takes over 3 s; nothing under /api/ is ever kept | e2e CK-206 |
| NFR-207 | Server next to the database (D-024, IMP-092) | the Worker runs in the data centre nearest the D1 primary (`placement` targeted at `gcp:us-west2`, Los Angeles), not nearest the phone, so the only long hop is the phone's one request | `cf-placement` header shows `remote-…` from a far location; request timings |
| NFR-208 | Database round trips in a row (IMP-093) | `GET /api/today` 1; Given, Skip, Undo and Change time 2 (was 2, 4–5, 4 and 4). The sign-in check runs alongside the reads, which only read; nothing is written before the session is confirmed, and reads of a session that fails are thrown away. The 5-minute session refresh is written after the reply | API tests count D1 calls per request |
| NFR-209 | Going to a tab (IMP-095) | a tab's data request starts when its tab is tapped (within 50 ms), not after its screen appears; a screen whose file is already loaded shows without waiting (React holds a screen that waited for its file for 300 ms). First visit to History, Schedule or Family with 280 ms per request: about 0.85 s → under 0.5 s | e2e: request start after the tap; timed with added delay |
| NFR-210 | The frame stays up (IMP-097) | while the app starts, reloads or opens a screen whose file is still loading, the bottom tab bar (with the right tab current) and a heading stay on screen; the content area shows skeleton rows with the word "Loading…", never a bare loading page | e2e: tab bar and heading visible while /api/me and the screen file are held back |
| NFR-211 | Earlier content stays while refreshing (IMP-098) | a screen opened again shows what it last showed at once (up to 30 minutes old) and refreshes in the background; after a saved change that copy is kept but marked out of date, and the screen says "Updating…" until the fresh answer replaces it. Nothing is kept on the phone's storage, only in memory | e2e: after a dose is given, History opens with its earlier content and "Updating…", then the new content |
| NFR-212 | No jumps (IMP-099) | skeleton rows take about the space of real rows, so the heading and first rows do not move when data arrives; the layout shift score of a first visit to each tab stays under 0.1 | e2e: CLS measured on each tab |
| NFR-213 | Timings (IMP-100) | the app marks, with the browser's performance timeline, the start and first data on screen for app start and every screen move (`care:start`, `care:<screen>:shown`, measures `care:boot`, `care:to:<screen>`); a signed-in phone sends these numbers (screen, milliseconds, nothing else) to `POST /api/timings` when it goes to the background, and the Worker logs them as `{event: "timing"}` for later checks | e2e reads the measures; API test: only known names and 0–60 000 ms accepted, nothing personal logged |
| NFR-214 | Loading shapes (IMP-160, daily review D10-18) | the grey skeleton under "Loading…" follows the screen: dose rows with a button (Today, a day), rows with a time column (Schedule), two-line rows (History, Family, Schedule changes), chart blocks (Trends) or a card (Report, Alerts, forms). The visible word stays (owner decision pending, IMP-160) | e2e: Trends shows chart blocks while held; CLS of first visits stays under 0.1 (NFR-212) |

## 5. Constraints
| ID | Constraint | Source |
|---|---|---|
| CON-201 | Which doses exist on a day comes only from `dosesOn` (002 FR-109) | 002 plan |
| CON-202 | Records are never deleted; undo sets `undone_at` | D-007 |

## 6. Interfaces & data
```
GET    /api/today                 -> {date, timeZone, now, doses:[Dose], band}
POST   /api/doses                 {itemId, at, status:'given'|'skipped', reason?, givenAt?} -> Dose
POST   /api/doses/:id/undo        -> Dose
GET    /api/live                  WebSocket upgrade; server sends {"type":"changed"}
```
`Dose = {itemId, kind, name, doseText, usualBy, hhmm, at, state, record?: {id, status, by, at, givenAt, reason}}`

| Entity | Fields |
|---|---|
| dose_record | id, circle_id, item_id, scheduled_at, care_date, status, reason, given_at, recorded_by, recorded_at, undone_at, undone_by |

Unique: one live record per (item_id, scheduled_at) where undone_at is null.

| Code | HTTP | Message |
|---|---|---|
| `dose_taken` | 409 | {name} already recorded this at {time}. |
| `dose_unknown` | 404 | That dose is not on the schedule. |

## 7. Edge cases
| Case | Expected | Req |
|---|---|---|
| Two people tap Given at once | one record; the other sees who | FR-206 |
| Dose time changed after it was given | record stays with the old dose (version in force) | CON-201 |
| Given at 23:50, viewed after midnight | belongs to yesterday; today starts fresh | FR-201 |
| Undo after someone else re-recorded | refused if record already undone | FR-205 |

## 8. Out of scope
Reminders and snooze (005), End (007), BP readings and urine (004), past days (008).
