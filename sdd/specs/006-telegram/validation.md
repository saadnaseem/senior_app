# Validation — 006-telegram

> Status: approved under D-013, 2026-12-06 · Results filled 2026-12-06 (passing; MV-61 needs the real bot)

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-501 | CK-53 | ✅ | groups listed, private chat left out |
| FR-502 | CK-53 | ✅ | connect sends "seniorApp is connected" |
| FR-503 | CK-53 | ✅ | HTTP 500 recorded and shown in settings; sweep finishes |
| FR-504 | CK-53 | ✅ | member gets 403 on groups and connect |
| FR-505 | CK-52 | ✅ | message contains the app link |
| FR-511 | CK-511 | ✅ | improvements.spec.ts: both states of the "Nobody" card and the Telegram card; axe |
| NFR-502 | CK-N502 | ✅ | alerts-delivery.test.ts: an error naming the URL reads `bot***` in settings, both tables, the log and the groups answer |
| NFR-501 | OS-61 | ✅ | token read only in telegram.ts URL; not in any response |
| FR-506 | CK-54 | ✅ | sent at 9:00 PM local, not 8:59; once a day; two sweeps at once send once |
| FR-507 | CK-54 | ✅ | exact text: doses, skip reason, not marked, still to come, BP latest + count, urine, Other entries, link; quiet day line |
| FR-508 | CK-54 | ✅ | default 21; admin sets 20 or off; member 403; 17 refused |
| FR-509 | CK-54 | ✅ | failure recorded and shown, retried at 9:05, skipped after the hour |
| all | CK-54 | evening summary: text, timing, once, admin setting, retry | tests/api/summary.test.ts |
| MV-61 | ⏳ | real bot + real group after deploy |

| Check | Proves | File |
|---|---|---|
| CK-53 | settings, groups, connect, admin only, error recorded | tests/api/alerts.test.ts |
| MV-61 | manual: add bot to the family group, Find my group, a real alert arrives | after deploy |
| OS-61 | review: token never returned or logged | grep |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-505, NFR-501 | CK-294c | ✅ | req-ids.test.ts |
| FR-506 | CK-294 | ✅ | long-day.test.ts: the summary once, at its hour, on the 25-hour day |
| FR-507 | CK-507 | ✅ | summary-text.test.ts: a dose after the summary hour; the cut at 4,096 characters |
| FR-510 | CK-510 | ✅ | tests/e2e/clock.spec.ts: the sheet names the group, starts on Cancel, and only the second button disconnects |
