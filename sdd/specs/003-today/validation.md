# Validation — 003-today

> Status: approved under D-013, 2026-12-06 · Results filled 2026-12-06 (unit/API 155, e2e 8, all passing)
> Note: the overdue and due band colours are proven by unit tests; the e2e server runs on the real clock, so it exercises later/given/skipped.

## 1. Traceability
| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-201 | CK-31, CK-35 | ✅ | today.test.ts list; e2e rows |
| FR-202 | CK-31 | ✅ | today.test.ts (unit) boundaries; API due→overdue |
| FR-203 | CK-32, CK-35 | ✅ | today.test.ts; e2e Given |
| FR-204 | CK-32, CK-35 | ✅ | today.test.ts reason trim + limit; e2e quick reason; e2e "Skip this dose" disabled until a reason is picked (IMP-128) |
| FR-205 | CK-32, CK-35 | ✅ | today.test.ts undo, same-day only; e2e undo both ways |
| FR-206 | CK-32 | ✅ | today.test.ts names who, simultaneous taps; e2e stale button gone |
| FR-207 | CK-31, CK-35 | ✅ | unit band priority + sentences; e2e "Nothing due yet" / "All given today"; audit-band.test.ts IMP-127 wordings |
| FR-208 | CK-33, CK-35 | ✅ | hub test; e2e 53 ms phone to phone |
| FR-209 | CK-35 | ✅ | e2e offline then back: caught up |
| FR-210 | CK-35 | ✅ | shared viewerTime (002 CK-21); same row code as Schedule |
| FR-211 | CK-32 | ✅ | today.test.ts given-at limits |
| FR-212 | CK-32 | ✅ | today.test.ts unknown doses |
| FR-213 | CK-35 | ✅ | empty state checked in browser |
| NFR-201 | CK-35 | ✅ | e2e: open app → one tap Given |
| NFR-202 | CK-35 | ✅ | e2e 53 ms |
| NFR-203 | CK-35 | ✅ | axe 0 serious/critical on today, skip-sheet, today-skipped; chips = colour + icon + word |
| NFR-204 | CK-36 | ✅ | 1,527 ms throttled |
| NFR-205 | build | ✅ | main JS 282 kB (gzip 89 kB), was 307 kB; History, Schedule, Family, Day are their own files |
| NFR-206 | CK-206 | ✅ | e2e: cache holds /index.html and /assets/index-*, no /api/; offline reload opens the app with "No connection — try again.", Try again recovers |
| NFR-207 | deploy | ✅ | test app 8fb67eac: requests entering SEA and SJC answer `cf-placement: remote-LAX` (was `local-…`) |
| NFR-208 | CK-208 | ✅ | round-trips.test.ts: Today 1 trip, Given 2, Change time 2, Undo 2 (counting D1 wrapper); no cookie: 0 trips and 401; signed-out cookie: 401; no circle seen yet: 2 trips, same answer |
| NFR-209 | CK-209 | ✅ | speed.spec.ts: data asked 39–74 ms after the tap (was about 320 ms). With 280 ms added per request, the first visit to History, Schedule or Family shows its data at 316–336 ms (was about 620 ms) |
| NFR-210 | CK-210 | ✅ | frame.spec.ts: with "who am I" held 1.5 s, /history shows the tab bar (History current), the History heading and 3 skeleton rows with Loading… within 1 s; a reload of Today shows the tab bar and a grey name bar; Trends with its file held shows the frame, not a blank |
| NFR-211 | CK-211 | ✅ | frame.spec.ts: after Given on Today and History's read held 1.5 s, History shows its earlier days at once with Updating… (no skeleton), then the fresh answer |
| NFR-212 | CK-212 | ✅ | frame.spec.ts with 400 ms added per request: layout shift 0 on the first visit to Today, History, Schedule and Family (was 0.095 on Today, from the "alerts off" card landing after the doses) |
| NFR-213 | CK-213 | ✅ | frame.spec.ts: care:boot, care:to:today/history/schedule/family measured (about 420–490 ms at 400 ms per request) and sent on going to the background (204); timings.test.ts: only known names, whole 0–60 000 ms, at most 20, signed in; log line holds name, ms and colo only |
| NFR-214 | CK-214 | ✅ | review-dec11.spec.ts: Trends held shows `data-skeleton="chart"`; frame.spec.ts CLS under 0.1 on each tab |
| CON-201 | CK-31 | ✅ | today.test.ts record stays with dose; start-tomorrow case |
| CON-202 | CK-32 | ✅ | trigger blocks DELETE; undo keeps row |

## 2. Checks
| Check | Proves | File |
|---|---|---|
| CK-31 | states at boundaries (t−1 min later, t due, t+30 overdue), band priority and sentences | tests/unit/today.test.ts |
| CK-32 | today list, given/skip/undo, duplicate refused with name, unknown dose refused, given-at limits, records never deleted, session required | tests/api/today.test.ts |
| CK-33 | a write notifies the hub | tests/api/today.test.ts |
| CK-35 | e2e: two phones, Given on one appears on the other ≤ 3 s, Skip with reason, Undo, band colours, axe | tests/e2e/today.spec.ts |
| CK-36 | Today usable ≤ 2 s throttled | tests/e2e/today.spec.ts |
| CK-180 | batch 8 logic: text size and theme parsing, intro visits, duplicate names, number format, compact axis labels | `tests/unit/prefs.test.ts`, `names.test.ts`, `measurements.test.ts`, `trends.test.ts` |
| CK-181 | e2e batch 8 at 390 × 844: focus to first error, chips, not found, Help, intro card, text size Largest, Dark, type radios, duplicate warning, urine empty, Trends axis; axe on each | `tests/e2e/batch8.spec.ts` |

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-215 | CK-39 | ✅ | e2e: Today says Loading… while /api/today is held, then the list |
| FR-216 | CK-37 | ✅ | dose-time.test.ts: one step, one log line, bad times change nothing |
| FR-217 | CK-38 | ✅ | today-yesterday.test.ts: 23:30 dose on Today at 00:10, counted, marked on yesterday, gone after 2 h |
| FR-218 | CK-35, unit | ✅ | today.test.ts thresholds; e2e confirm sheet + axe |
| FR-219 | CK-128 | ✅ | e2e: error clears when the field changes |
| FR-220 | CK-39 | ✅ | e2e: banner on setOffline(true), gone when back, axe |
| FR-250 | CK-181 | ✅ | batch8.spec.ts: Add item with errors → focus on the first; BP sheet → focus on Systolic |
| FR-251 | CK-181 | ✅ | batch8.spec.ts: each chip has its own icon and word, light and dark, axe |
| FR-252 | CK-180, CK-181 | ✅ | prefs.test.ts introVisible; batch8.spec.ts: card shown, Got it hides it after reload, axe |
| FR-240 | CK-32 | ✅ | today.test.ts FR-240: given early, item stopped, undo → 200 with the dose built from its versions (404 `dose_unknown` on the old code); mark and retime use the same fallback |
| FR-241 | CK-32 | ✅ | dst-gap.test.ts: 02:15 / 02:45 / 03:00 / 03:15 on NY 2027-03-14 are four doses; marking 02:15 and snoozing 02:45 touch only those |
| FR-221 | CK-221 | ✅ | today.test.ts FR-221: the hub skips the socket whose live id made the write and tells the others; unit test: a dose reply replaces that dose in today or yesterday, and a stale refresh is dropped |
| FR-222 | CK-222 | ✅ | api-cache.test.ts: one request for two readers; last answer drawn and forgotten after a save; a read from before a save is not joined or kept; a refused launch read stays quiet and is asked again. Bundle: zod no longer in the web app (305 kB, was 398 kB) |
| FR-223 | CK-223 | ✅ | e2e today: header shows "· h:mm AM/PM in <place>" |
| FR-230 | CK-230 | ✅ | today.test.ts (unit) band with yesterday's marked and open doses, unsorted list |
| FR-231 | CK-231 | ✅ | e2e batch6: quick reason and band label use the recipient name |
| FR-232 | CK-232 | ✅ | e2e batch6: at 390 px the time is one line and the BP row is two lines |
| FR-251 (outlined Overdue) | CK-086 | ✅ | review.spec.ts: Overdue chip has a 2px border, white background, #A4231C text; axe clean |
| FR-253 | CK-253 | ✅ | review.spec.ts: four tabs, one svg each, ≥ 64px, current tab aria-current and filled icon; batch8: labels one line at Largest |
| FR-254 | CK-086 | ✅ | review.spec.ts: Log a reading comes before Today's doses, buttons ≥ 56px, Blood pressure opens the Add a reading sheet |
| FR-255 | CK-255 | ✅ | review.spec.ts: Name shows 0/40, typing 45 stops at 40 and shows 40/40 |
| FR-256 | CK-256 | ✅ | speed.spec.ts: with the save held 1 s the row shows Saving… 25 ms after the tap and no Undo; a failed save puts Given back and shows the error; a good one shows who and when |
| FR-257 | CK-257 | ✅ | kinds.spec.ts: icon-only tag beside the name (no visible word, kind name for screen readers), no status tint; axe clean light and dark. Contrast: Medicine 8.9:1, Insulin 8.9:1, Exercise 6.3:1 (dark 8.8, 9.3, 8.8) |
| FR-258 | CK-258 | ✅ | review-fixes.test.ts: given by Ayesha, undone by Omar → the open dose carries both names and times; given again clears it. today.spec.ts: undoing Bilal's entry asks "Undo Bilal's entry?", and the guest's row then says "Marked, then undone at 8:55 PM. Check before giving." (IMP-274) |
| FR-259 | CK-259 | ✅ | review-fixes.test.ts: a 23:30 insulin never marked is not in Today's answer at 08:00 the next day and is on yesterday's History day, where it can be marked; clock.spec.ts CK-259b: on Today at 00:30, gone from it at 08:00, on yesterday's History day. today.test.ts (unit): yesterday's dose inside the window is still an alarm; `shown` follows FR-207 |
| FR-260 | CK-260 | ✅ | review-fixes.test.ts: Metformin 01:00 given at 01:56, moved to 03:30 with Start now → the 03:30 dose says already given at the 01:00 dose by Omar; a second time of the same schedule (08:00 / 20:00) says nothing |
| FR-261 | CK-261 | ✅ | today.test.ts (unit): Metformin 1:00 AM overdue with Insulin 2:40 AM due → "Also due now: Insulin 2:40 AM" |
| FR-262 | CK-262 | ✅ | review-fixes.test.ts: undoing a BP check completed by 130/85 removes the reading (Today's BP list empty) |
| FR-263 | CK-263 | ✅ | review-fixes.spec.ts: with no phone and no Telegram group, Today does not show "Nobody will be alerted" (owner 2026-12-14); Alerts says it (CK-56) |
| FR-264 | CK-264 | ✅ | review.spec.ts: on a 390 × 844 phone the overdue dose's Given button is on the first screen, and Log a reading follows the doses |
| FR-265 | CK-265 | ✅ | backlog.spec.ts: a Later dose's Given is outlined; a due dose's is solid |
| FR-266 | CK-266 | ✅ | backlog.spec.ts: Today has no "Add urine" / "Add a reading" buttons; Log a reading opens the sheets; the day page has the same grid (FR-291) |
| FR-267 | CK-267 | ✅ | backlog.spec.ts: "you 9:00 PM" is one line at 390px |
| FR-268 | CK-268 | ✅ | backlog.spec.ts: at Largest the tab words are 18–20px and at least 4px apart |
| FR-269 | CK-269 | ✅ | audit-band.test.ts: at 00:05 a 22:30 open dose and a 00:00 dose are named with their days and counted apart |
| FR-270 | CK-270 | ✅ | dec10-today.spec.ts: the Stop sheet opens with Cancel focused (Sheet `data-autofocus`; also Remove reading, Sign out, Leave, Remove member, Let in) |
| FR-271 | CK-271 | ✅ | dec10-today.spec.ts: Undo is 16px or more from Change time |
| FR-272 | CK-271 | ✅ | dec10-today.spec.ts: Skip is at least 112px wide |
| FR-273 | CK-273 | ✅ | review-dec11.test.ts isHighAlert and lastGivenOf; review-dec11.spec.ts: an insulin dose given 3 hours early shows the box with the last dose and dose text, Cancel focused and filled |
| FR-274 | CK-274 | ✅ | review-dec11.spec.ts: at 390 × 400 the tab bar is position static; at 390 × 844 it is sticky. Re-measure numbers in improvements.md IMP-145 |
| FR-258 (amber box), FR-263 (button) | CK-258, CK-263 | ✅ | Today.tsx; checked in the browser |
| FR-218 (label) | CK-218 | ✅ | audit-2026-12-10.test.ts timingText: 20 minutes early, 1 hour 5 minutes late, nothing within the limits |
| FR-254 (timed unit items) | CK-254 | ✅ | custom.test.ts: Blood sugar at 08:00 is in logs; a 15:00 reading is its own entry, the dose stays open |
| FR-263 (placement) | CK-263 | ✅ | Superseded 2026-12-14: the card is no longer on Today |
| FR-275 | CK-275 | ✅ | give-all.test.ts: offered from 15 minutes late; Given then On time moves given_at to the dose time; Given on time in one write |
| FR-276 | CK-276 | ✅ | give-all.test.ts: only medicines and plain Other items; one record each with its own Undo; insulin, BP, undone refused with nothing written; someone else's mark kept and named; on time; mixed times refused |
| FR-277 | CK-277 | ✅ | swipe.test.ts: order, ends, sub-pages, short / vertical / slow moves; dec13.spec.ts: real touch swipes in Chrome at 390 × 844 go Today → History → Schedule → Family and back; none past the end, from the screen edge, mostly vertical, or with a sheet open; tapping a tab still works |
| FR-275, FR-276 (edge cases) | CK-275b | ✅ | edge-dec13.test.ts: on time across midnight; 25 doses at one time; my own earlier mark reported; one dose refused; no session 401. dec13.spec.ts: 20 minutes late, It was on time sets given_at to the dose time. FR-277: zoomed-in pages and two-finger moves never change tab (swipe.ts) |
| FR-277 (slide) | CK-277, CK-277b | ✅ | swipe.test.ts: direction lock at 10px, 35% / 70px in 0.8 s / flick, resistance ends. dec13.spec.ts: mid-swipe the page is 100px over and the tab bar did not move; past Family it moves 25px and slides back; a short slow drag slides back; the window never scrolls sideways; reduced motion changes tab with no movement. Frames at 40, 90, 150 ms after release show the old page leaving beside the new one |
| FR-282 | CK-086, CK-264, CK-44, CK-181 | ⏳ | review.spec.ts: Log a reading comes before Today's doses and the overdue Given is still on the first screen; today.spec.ts, batch8.spec.ts, custom.spec.ts: no empty reading section on Today; checked in the browser at 375 × 812 |
| FR-283 | CK-283 | ⏳ | kinds.spec.ts: each row carries its kind's edge (data-edge, 8px left border) on Today, Schedule and the reading lists; checked in the browser, light and dark |
| FR-284 | CK-284 | ✅ | given-time.test.ts: which day a picked time means, the 12-hour and 2-hour limits, 23- and 25-hour days; dose-time.test.ts: the same rule on Given at, Change time and Give all; dec23-today.spec.ts: 12:30 AM picked for last night's 10:00 PM dose is sent as today 12:30 AM |
| FR-284 (moved dose, the reason) | CK-284 | ✅ | dose-time.test.ts: moved 8:00 AM to 9:00 PM, 8:05 AM entered that evening, after an undo and the next morning, by Given, Change time and Give all; the refusal says why; given-time.test.ts: at every clock time the sheet and the server agree |
| FR-285 | CK-284 | ✅ | dec23-today.spec.ts: the sheet names the day and changes it with the time; the row says "2 hours 30 minutes late" |
| FR-218 (Cancel first) | CK-218b | ✅ | dec23-today.spec.ts: an early medicine's sheet starts on Cancel, above "Yes, given now", and Enter records nothing; the late sheet starts on Given just now |
| FR-256 (neutral chip), FR-286 | CK-253, CK-286 | ✅ | api-timeout.test.ts: a change stops waiting at 12 s, a read at 30 s, a half-sent answer counts as none, kept copies are out of date; dec23-today.spec.ts: a save with no answer never shows green and then says it may or may not have been saved |
| FR-206 (sheet stays), FR-287 | CK-258, CK-258b | ✅ | dec23-today.spec.ts: a Skip that fails offline keeps the sheet and the typed reason; Back closes a sheet and stays on Today; Cancel leaves no extra Back step (CK-258c: also when a tab is tapped as it closes); two sheets in a row are one step |
| FR-288 | CK-288 | ✅ | dec23-today.spec.ts: History, Schedule, Family and Back put focus on the heading; first opening does not |
| FR-289 | CK-289 | ✅ | dec23-today.spec.ts: the time field is invalid, described by its error and focused; axe finds nothing serious on that sheet |
| NFR-220 | CK-265 | ✅ | dec23-today.spec.ts with layout.ts: every word's drawn lines measured on Today, Schedule, a History day and the report at 195, 320 and 390 px, Normal and Largest, with Hydrochlorothiazide and a 38-letter name |
| FR-290 | CK-290 | ✅ | dec23-today.spec.ts: the card shows with a sweep 6 minutes old, not at 5 and not when none ever ran; the overdue Given stays on the first screen |
| FR-291 | CK-291 | ✅ | dec23-today.spec.ts: a past day with no readings shows the grid and no empty sections, dose rows with the kind tag and Given, Skip; Given asks for the time; a view-only day has no buttons |
| FR-282 (As needed order) | CK-272 | ✅ | dec23-today.spec.ts: doses, As needed, Log a reading while a dose is due; the first overdue Given is on the first screen |
| FR-218, FR-258, FR-260, FR-264, FR-276 (rules) | — | ✅ | dose-rules.test.ts: the order, Give all rows, and when Given and Undo ask first |
| FR-292 | CK-292 | ✅ | loader.test.ts: the newest request wins, another path never shows the previous one's data; app-web-dec23.spec.ts: a slow 90-day answer never replaces 7 days |
| FR-293 | CK-293 | ✅ | app-safety.test.ts; app-web-dec23.spec.ts: a broken History shows the message, and Family opens from the tab bar |
| FR-294 | CK-294 | ✅ | app-safety.test.ts: 200 with HTML is `server_error` |
| FR-295 | CK-295 | ✅ | sw.test.ts: a tap focuses the open app and sends the address; app-safety.test.ts. A tap on a real phone: MV-295 ⏳ |
| NFR-215 | CK-215 | ✅ | app-safety.test.ts shouldReload; app-web-dec23.spec.ts: same build stays, typed text stays, another build reloads once and does not loop |
| NFR-216 | CK-216 | ✅ | live-socket.test.ts with a fake socket |
| NFR-217 | CK-217 | ✅ | sw.test.ts with a fake cache |
| NFR-218 | CK-218 | ✅ | app-web-dec23.spec.ts: every button and link on Family, brought into view, is wholly above the bar at normal and Largest text |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-213 | CK-213 | ✅ | tests/e2e/clock.spec.ts: the empty Today leads to the Schedule |
| FR-210, FR-223 | CK-223 | ✅ | tests/e2e/clock.spec.ts: date, time and place in the header; a Karachi phone sees its own time and "next day", a New York one does not |
| FR-214 | CK-214 | ✅ | tests/e2e/clock.spec.ts: with no touch, Today asks again within a minute and moves to the new day at midnight |
| FR-202, FR-113 | CK-294b | ✅ | tests/e2e/clock.spec.ts: Sunday 1 November lasts 25 hours on screen |
| FR-264, FR-282, NFR-203 | CK-264b | ✅ | tests/e2e/clock.spec.ts: the overdue Given on the first screen, header at most 80 px, readings after the doses; axe light and dark |
| FR-278, FR-279, FR-294 | CK-278 | ✅ | tests/e2e/clock.spec.ts: two saves at once each keep their own Saving…; an HTML answer is an error, said in view from the foot of the page |
| FR-280, FR-281 | CK-294c | ✅ | req-ids.test.ts |
| FR-283 | CK-283b | ✅ | tests/e2e/clock.spec.ts: 8 px edge, one colour a kind, 12 px between cards, on Today and Schedule |
| FR-284, FR-285 | CK-284c | ✅ | tests/e2e/clock.spec.ts: 12:30 AM given for last night's dose, saved by the real server on Friday's chart |
| NFR-201 | CK-408 | ✅ | tests/e2e/clock.spec.ts: open, one tap, saved |
| NFR-202 | CK-301b | ✅ | tests/e2e/clock.spec.ts: the other phone within 3 s |
| NFR-205 | CK-205 | ✅ | tests/e2e/clock.spec.ts: the first download has Today and not the other tabs, which follow by themselves |
| NFR-207 | CK-294d | ✅ | e2e-clock.test.ts: placement is in wrangler.jsonc |

## Today and forms batch (2026-12-24)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-296 (IMP-236) | CK-236 | ✅ | dec24-today.spec.ts: "Edit Paracetamol at …"; last night's open dose and tonight's have different button names |
