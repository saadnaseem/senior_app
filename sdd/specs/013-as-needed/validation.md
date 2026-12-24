# Validation — 013-as-needed

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-1301 | CK-1301 | ✅ | as-needed.test.ts: no-times medicine needs asNeeded; insulin, BP, 30 h refused; dec13.spec.ts: form adds it with limits (axe clean) |
| FR-1302 | CK-1302 | ✅ | as-needed.test.ts: no dose rows; 12 hours of sweeps send nothing; Schedule shows "As needed" and the limits (dec13.spec.ts) |
| FR-1303 | CK-1303 | ✅ | as-needed.test.ts: recent lists who and when, yesterday's too; dec13.spec.ts: Last given, "1 today · at most 4 · next from"; dec23-today.spec.ts CK-272: right after the doses, above Log a reading |
| FR-1304 | CK-1304 | ✅ | as-needed.test.ts: entry saved, number refused, report series `given`, History day lists it |
| FR-1305 | CK-1305 | ✅ | as-needed.test.ts: gap, daily limit, no-gap hour, yesterday, picked earlier time; dec13.spec.ts: sheet asks, Cancel leads (axe clean) |
| FR-1306 | CK-1306 | ✅ | as-needed.test.ts: 409 `as_needed_check` with words; confirmed saves; two phones a minute apart |
| FR-1307 | CK-1307 | ✅ | as-needed.test.ts: limits edit and show in changes; switching to set times refused |
| FR-1308 | CK-1308 | ✅ | as-needed.test.ts: summary line "Paracetamol (as needed): given at 2:10 PM, 7:10 PM" |
| NFR-1301 | migration | ✅ | 0015 only adds two nullable columns |
| NFR-1302 | axe | ✅ | dec13.spec.ts: form, check sheet, Give all sheet |
| FR-276 (UI) | CK-276 | ✅ | dec13.spec.ts: Give all (2) on a due slot, sheet lists each, notice names them |
| edge cases | CK-1309 | ✅ | edge-dec13.test.ts: exactly the gap is fine, a minute less asks; limit is per care day; confirmed saves past the limit; a stopped one keeps its doses as "Given" with no card; doctor report lists it with limits; the other carer's name in the check; e2e: gap 30 refused on the form |
| FR-1305, FR-1303 (IMP-288) | CK-1310 | ✅ | asNeeded.test.ts: at the limit the limit is said, not a next time; a picked earlier time names the nearest dose and no next time |
| FR-1303, FR-1305, FR-1306 (25-hour day, IMP-294) | CK-294 | ✅ | long-day.test.ts: a dose from the day's first hour counts in its last, and one from its last hour counts for a picked time in its first; a 24-hour day still looks back 24 hours |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-1310, NFR-1302 | CK-1310b | ✅ | tests/e2e/clock.spec.ts: "Yes, give another now" is the moment of the tap, seven minutes after the sheet opened; the heading fits the case; axe on both sheets |
| NFR-1301 | CK-1301m | ✅ | req-ids.test.ts: 0015 on a chart in use keeps every row |

## Today and forms batch (2026-12-24)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-1311, FR-1312 (IMP-232) | CK-232 | ✅ | dec24-today.spec.ts: one place on Today with Edit and Remove; the check sheet leads to a picked time |
| FR-1313 (IMP-189) | CK-189 | ✅ | asNeeded.test.ts |
