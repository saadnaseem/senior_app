# Validation — 006-telegram

> Status: approved under D-013, 2026-12-06 · Results filled 2026-12-06 (passing; MV-61 needs the real bot)

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-501 | CK-53 | ✅ | groups listed, private chat left out |
| FR-502 | CK-53 | ✅ | connect sends "Care chart is connected" |
| FR-503 | CK-53 | ✅ | HTTP 500 recorded and shown in settings; sweep finishes |
| FR-504 | CK-53 | ✅ | member gets 403 on groups and connect |
| FR-505 | CK-52 | ✅ | message contains the app link |
| NFR-501 | OS-61 | ✅ | token read only in telegram.ts URL; not in any response |
| all | MV-61 | ⏳ | real bot + real group after deploy |

| Check | Proves | File |
|---|---|---|
| CK-53 | settings, groups, connect, admin only, error recorded | tests/api/alerts.test.ts |
| MV-61 | manual: add bot to the family group, Find my group, a real alert arrives | after deploy |
| OS-61 | review: token never returned or logged | grep |
