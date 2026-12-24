# Validation — 011-export

> Status: approved, 2026-12-06 · Results filled 2026-12-06 (passing; MV-111 needs a real phone)

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-1001 | CK-112, CK-114 | ✅ | one file `seniorApp-export-<today>.zip`, files inside one dated folder |
| FR-1002 | CK-111, CK-114 | ✅ | all eight files, also for an empty chart |
| FR-1003 | CK-111, CK-113 | ✅ | live records only; daily summary equals History in the API test |
| FR-1004 | CK-111, CK-113 | ✅ | undone dose and removed reading with who and when |
| FR-1005 | CK-111, CK-114 | ✅ | BOM, header row, CRLF, RFC 4180 quoting of comma and quote |
| FR-1006 | CK-111 | ✅ | `=`, `-`, `@` cells get a leading `'`; numbers are untouched |
| FR-1007 | CK-113 | ✅ | no PIN hash, salt, invite token, session cookie or push keys in the response |
| FR-1008 | CK-113 | ✅ | 401 without a session |
| FR-1009 | CK-114 | ✅ | file list and privacy note on the screen |
| FR-1010 | CK-1010 | ✅ | api export.test.ts: three years joined equal the whole export, bad years refused; app-web-dec23.spec.ts: the download asks by year |
| FR-1011 | CK-111 | ✅ | unit export.test.ts: as_needed.csv, other.csv without it, the audit words and the schedule columns; as-needed.test.ts: the limits come from the server |
| FR-1012 | CK-1009 | ✅ | clock.spec.ts: the files named on the screen are the files in the ZIP; wording checked by eye |
| NFR-1001 | OS-111 | ✅ | versions, dose records, readings = 3 queries; ZIP built on the phone |
| NFR-1002 | CK-112, CK-114 | ✅ | CRC-32 matches; `unzip -t` reports no errors |
| NFR-1003 | CK-114 | ✅ | axe 0 serious on the Export screen |
| — | MV-111 | ⏳ | download on a real iPhone and Android phone; open a CSV in a spreadsheet |

| Check | Proves | File |
|---|---|---|
| CK-111 | CSV rules, every file's rows and the audit log | tests/unit/export.test.ts |
| CK-112 | CRC-32, ZIP reads back, file name | tests/unit/export.test.ts |
| CK-113 | API: sign-in, records by name, no secrets, equality with History | tests/api/export.test.ts |
| CK-114 | e2e: Export screen, download passes `unzip -t`, axe | tests/e2e/history.spec.ts |
| MV-111 | manual: real phones | after deploy |
| OS-111 | review: 3 queries | src/worker/routes/export.ts |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-1003 | CK-294e | ✅ | totals-agree.test.ts |
| FR-1009 | CK-1009 | ✅ | tests/e2e/clock.spec.ts: the files named on the screen are the files in the ZIP; the privacy note |
| NFR-1001 | CK-294c | ✅ | req-ids.test.ts |
| NFR-1003 | CK-13b | ✅ | tests/e2e/clock.spec.ts: axe |
