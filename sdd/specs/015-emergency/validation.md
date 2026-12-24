# Validation — 015-emergency

> Status: approved, 2026-12-10 · Results filled 2026-12-23 on branch `emergency-info`

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-1501 | CK-1505 | ✅ | Emergency info link in the name's row on Today, ≥ 48 px; Family links to it; the button goes under the name where both do not fit (CK-265, 195 to 390 px) |
| FR-1502 | CK-1501, CK-1505 | ✅ | never saved: empty parts, version 0; view shows the parts in order |
| FR-1503 | CK-1501 | ✅ | insulin and as-needed listed with dose, times or gap; BP check and plain Other left out |
| FR-1504 | CK-1502, CK-1505 | ✅ | `tel:+922134861234`, ≥ 48 px; nine contacts refused |
| FR-1505 | CK-1501 | ✅ | two saves by two members; both kept; history names who and the parts; a spaces-only save makes no version |
| FR-1506 | CK-1502, CK-1506 | ✅ | Cancel with typed changes asks first; second save from version 0 → 409 "Mom changed it just now. Your changes were not saved." with the latest |
| FR-1507 | CK-1502, CK-1505 | ✅ | allergies 501, dob 41, phone "call him", blank name each refused with the field; the screen names the phone before sending |
| FR-1508 | CK-1505 | ✅ | in print styles the tabs and buttons are hidden and the info stays; a paper print is not checked (IMP-049) |
| FR-1509 | CK-1503 | ✅ | data.json keeps both versions; emergency.csv has the latest |
| FR-1510 | CK-1506 | ✅ | an old answer held past a save does not replace it; save calls `notify`; the screen listens with `useLive` |
| NFR-1501 | CK-1503 | ✅ | GET and PUT need a session (401) |
| NFR-1502 | CK-1505 | ✅ | axe 0 serious on view and editor |

| Check | Proves | File |
|---|---|---|
| CK-1501 – CK-1503 | API | tests/api/emergency.test.ts |
| CK-1505, CK-1506 | the screen at 390 px | tests/e2e/emergency.spec.ts |
