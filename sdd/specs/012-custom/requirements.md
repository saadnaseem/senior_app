# Requirements — 012-custom

> Status: approved · Owner asked 2026-12-06: "include an option to add anything and what it is … person can add time, or it can be optional, so it won't beep … let the person determine the units … when person adds the data, note the local time of the patient". Choices confirmed by the owner the same day: number + unit or just Done; timed items remind like medicines; values show in Trends, the report and the export.

## 1. Summary
The schedule gets a fourth type, **Other**, for anything the family wants to track: blood sugar,
weight, water, a walk, eye drops. The person names it, may give it a unit (mg/dL, kg, glasses),
and may give it times. With times it appears on Today and reminds and escalates like a medicine;
marking it asks for the number (or is one tap when there is no unit). Without times it never
beeps and is logged from its own section on Today. Every entry keeps the moment it was saved,
shown in Dad's local time, and goes into History, Trends, the doctor report and the export.

## 2. Links
D-022. Builds on 002 (schedule), 003 (Today), 004 (entries), 005–007 (alerts), 008–011.

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-1101 | THE schedule SHALL offer the type "Other" with a name (required), a unit (optional, up to 20 characters) and 0 to 6 times; the other types still need at least one time. | must |
| FR-1102 | An Other item with times SHALL appear on Today at each time and SHALL remind, escalate, snooze and end exactly as a medicine does (005–007). | must |
| FR-1103 | An Other item with no times SHALL never send alerts and SHALL appear on Today (and on past days) in its own section, "{name} today", listing its entries with an "Add {name}" button. | must |
| FR-1104 | WHEN an item has a unit, marking its dose and adding an entry SHALL ask for a number (decimals allowed, -1,000,000 to 1,000,000) and accept an optional note (up to 80 characters; 200 on the Note item, 004 FR-351); WHEN it has no unit, Given / Add SHALL be one tap ("Done"), with an optional note when adding. | must |
| FR-1105 | Every entry SHALL store the instant it was taken (now by default, or a picked time on that day) and show it in Dad's local time with who saved it. | must |
| FR-1106 | Entries SHALL follow 004/008 rules: removable (kept, marked removed, with who and when), correctable for 30 days, and listed in the day log. Removing an entry that completed a dose opens the dose again. | must |
| FR-1107 | An entry SHALL keep the unit it was saved with, so a later unit change does not change its meaning; editing the unit is logged like other schedule changes. | must |
| FR-1108 | Trends SHALL show a chart and table for each Other item that has a unit and entries in the range. | must |
| FR-1109 | The doctor report SHALL list each Other item's entries in the range (when, value, note) with the count, and the average when it has a unit. | must |
| FR-1110 | The export SHALL include `other.csv` (date, time, item, value, unit, note, who, UTC time, item id), and the audit log SHALL include custom entries. As-needed medicines have their own file (011 FR-1011). | must |
| FR-1111 | THE app SHALL NOT label custom values high, low, normal or abnormal. | must |
| FR-1112 | An Other item with a unit MAY set a lowest and a highest number (either optional; lowest below highest). WHEN an entry is outside them, THE system SHALL refuse it with "Enter 20 to 600 mg/dL." and save nothing; this catches typing mistakes and is not a judgement (FR-1111). The Add form SHALL offer a "Blood sugar" shortcut filling name Blood sugar, unit mg/dL, 20 to 600. Changing the limits is a schedule change shown in Recent changes as "limits"; an edit of an entry (004 FR-313) uses the limits in force when it was taken. (improvements IMP-007) | must |
| FR-1113 | (improvements IMP-088, review 2026-12-09) "What is it?" SHALL offer **Blood sugar (mg/dL)** as its own choice beside Insulin, Medicine, BP check and Other. Picking it fills the FR-1112 shortcut (Blood sugar, mg/dL, 20 to 600); it is saved as an Other item, so History, Trends, the report and export treat it like any Other item. | should |
| FR-1115 | (review 2026-12-24, IMP-342) A typed number with a thousands comma ("1,200", the way the app itself prints it) SHALL never be saved as a decimal (1.2). It is refused with the field's usual "Enter a number in {unit}."; a single decimal comma ("7,5") is still read as 7.5. The same holds for an item's lowest and highest numbers. | must |
| FR-1114 | (IMP-214) A number SHALL never be saved under a unit the person did not see. The app sends the unit its field shows; IF the item had another unit (or none) at the time the entry is for THEN THE server SHALL refuse it (`unit_changed`, 409, with that unit and its limits) and save nothing, and the sheet SHALL show the right unit, say so with the day ("Weight was in lb on Wednesday, December 9. Check the number, then save."), keep what was typed and wait for a second Save. Phones that send no unit work as before. | must |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-1101 | Data kept | the migration keeps every existing item, version, record and reading | migration test |
| NFR-1102 | Accessibility | WCAG 2.2 AA on the form, Today and the entry sheet | axe |

## 5. Interfaces & data
- Migration 0006 only adds (rebuilding `care_item` or `measurement` to change their CHECKs would
  break the foreign keys that point at them, D-022): `care_item.is_custom` (an Other item is stored
  with kind `medicine` so it reminds like one, and read back as `custom`);
  `care_item_version.unit` (TEXT, null = no unit); table `custom_entry` (`item_id`, `value` REAL or
  null for Done, `unit` copied from the item, `note`, `taken_at`, `care_date`, who and when, removed
  who and when, never deleted); `dose_record.entry_id` links a scheduled dose to the entry that
  completed it.
- `POST /api/schedule` and `PUT /api/schedule/:id` accept `unit`; `times` may be empty for `custom`.
- `POST /api/measurements {kind:'custom', itemId, value, unit?, note?, takenAt?, dose?}`. `unit` is the one shown when it was typed (FR-1114).
- `POST /api/doses` refuses `given` for a custom item that has a unit (`invalid_input`, fields `value`); skipping works.
- Today and day bodies gain `logs: [{itemId, name, unit, entries}]`; Measurement gains `itemId, name, value, unit, note`.
- Trends and report bodies gain `custom: [{itemId, name, unit, points: [{takenAt, value, note}]}]`,
  one series per item and unit.

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| Other item saved with no times | listed on Schedule as "Anytime"; no dose rows; no alerts | FR-1101, FR-1103 |
| Unit changed from mg/dL to mmol/L | old entries keep mg/dL; the change shows in Recent changes | FR-1107 |
| Value 5.6 | stored and shown as 5.6 | FR-1104 |
| Value -0.0001 (rounds to zero at 3 decimals) | shown as 0, never "-0" | FR-1104 |
| Entry added at 23:50 for yesterday (picked time) | counts on yesterday; shown "added later" | FR-1105, FR-1106 |
| Item with times stopped | no more doses or alerts; its entries stay in History and exports | FR-1102, FR-1106 |

## 7. Out of scope
Several numbers per entry (BP has its own type), choice lists, photos, targets or ranges.
