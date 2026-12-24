# Validation — 012-custom

> Status: approved, 2026-12-06 · Results filled 2026-12-06 (passing; MV-121 needs a real phone)

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-1101 | CK-121, CK-126 | ✅ | Other with no times and a unit saves; medicine with no times is refused; unit over 20 characters refused; the form hides Dose and makes times optional |
| FR-1102 | CK-52, CK-122 | ✅ | a timed Other item is a dose on Today; the sweep sends "Blood sugar 8:30 AM is due now" and goes quiet once its entry is saved |
| FR-1103 | CK-52, CK-122, CK-126 | ✅ | an untimed item has no dose rows and never rings; it has its own section on Today with "Add {name}" |
| FR-1104 | CK-122, CK-125, CK-126 | ✅ | a unit dose refuses one-tap Given and needs a number in range (5.6 kept); no unit is one tap / "Done" and takes no number |
| FR-1105 | CK-122, CK-126 | ✅ | a picked 23:50 time counts on that day, marked added later; the entry shows Dad's time and who; an entry rounded to just before the item was added still saves |
| FR-1106 | CK-123 | ✅ | removing the entry that completed a dose opens the dose; undoing the dose removes the entry; a stopped item takes no new entries; the day log lists entries |
| FR-1107 | CK-123 | ✅ | after mg/dL → mmol/L, the old entry keeps mg/dL; Recent changes shows the unit change |
| FR-1108 | CK-124, CK-125 | ✅ | one series per item and unit; chart and table on Trends (checked at 375 px) |
| FR-1109 | CK-124, CK-125 | ✅ | report section per item with entries, count, average, lowest and highest |
| FR-1110 | CK-111, CK-124, CK-126 | ✅ | `other.csv`, a `unit` column in schedule.csv, Other entries in the audit log with removals |
| FR-1111 | CK-125 | ✅ | the summary text has no high / low / normal words |
| FR-1113 | CK-1113 | ✅ | review.spec.ts: Blood sugar (mg/dL) choice fills name, unit, 20 and 600; Other afterwards clears the unit; batch8 counts five type options |
| NFR-1101 | CK-121, full suite | ✅ | migration 0006 only adds; existing kinds read back unchanged; all 011 and earlier tests pass on it |
| NFR-1102 | CK-126 | ✅ | axe 0 serious on the Other form, the value sheet and Today with an Other section |
| — | MV-121 | ⏳ | on the live app: add an Other item, log it from a real phone, get its reminder |

| Check | Proves | File |
|---|---|---|
| CK-52 | alerts for timed Other items, none for untimed | tests/api/alerts.test.ts |
| CK-121 – CK-124 | API: schedule, Today, entries, removal, units, trends, report, export | tests/api/custom.test.ts |
| CK-125 | value rules, formatting, summary text | tests/unit/custom.test.ts |
| CK-111 | export files with Other entries | tests/unit/export.test.ts |
| CK-126 | e2e at phone size: form, Today section, value sheet, timed dose, export list, axe | tests/e2e/custom.spec.ts |
| MV-121 | manual: real phone | after deploy |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| NFR-1102 | CK-13b | ✅ | tests/e2e/clock.spec.ts: axe on the Other form |

## Today and forms batch (2026-12-24)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-1114 (IMP-214) | CK-214 | ✅ | unit-changed.test.ts: refused with the old unit, saved once it is sent, no unit sent works as before; dec24-today.spec.ts: the sheet changes its label and keeps the number |
