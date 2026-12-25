# Requirements — 015-emergency

> Status: approved under the owner's instruction of 2026-12-10 (feature audit row 30). D-041.
> Built first as 014 on branch `care-extras` (Dad's app bc08f831, 2026-12-10), then replaced there by
> later deploys that did not have it. Moved here, renumbered 015, on the owner's word of 2026-12-23.

## 1. Summary
When something goes wrong, the person beside Dad (or a sibling on the phone to a hospital)
needs his allergies, conditions, current medicines and the doctor's number at once. **Emergency
info** is one screen, one tap from Today: what the family typed (date of birth, allergies,
conditions, other notes, doctors and contacts with tap-to-call numbers) and the medicine list
read live from the schedule, so it is never out of date. Anyone in the circle can edit it; every
save is kept with who and when. It prints for the fridge or a hospital bag.

## 2. Links
D-041. Builds on 001 (members), 002 (schedule, D-009 anyone edits with a log), 010 (print, D-020), 011 (export), 013.

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-1501 | Today SHALL have an **Emergency info** button in the header row beside the person's name (48 px tall, in the name's own row, so the header stays tight, 003 FR-282); the Family screen SHALL link to it too. It opens `/emergency`. | must |
| FR-1502 | Emergency info SHALL show, in this order: Allergies, Conditions, Medicines, Doctors and contacts, Date of birth, Other notes. Empty typed fields read "Not added". | must |
| FR-1503 | Medicines SHALL list every medicine and insulin item in force now, read from the schedule: name, dose and times (or "As needed", with its gap and daily limit, 013). It SHALL say it comes from the schedule. | must |
| FR-1504 | Each contact SHALL have a name (required), a role or relation (optional) and a phone number (required); the number SHALL be a `tel:` link 48 px tall. At most 8 contacts. | must |
| FR-1505 | Any member SHALL be able to edit and save it. Each save SHALL keep the earlier version (never deleted) and show "Updated {ago} by {name}". The latest 20 saves SHALL be listed with who, when and which parts changed. | must |
| FR-1506 | WHEN someone else saved after this phone opened the editor, the save SHALL be refused with "{name} changed it just now. Your changes were not saved." and the latest version shown (`emergency_conflict`). Leaving the editor with typed changes, by Cancel too, SHALL ask first (001 leave guard). | must |
| FR-1507 | Limits: allergies, conditions and notes up to 500 characters each; date of birth up to 40; contact name 60, role 40, phone 30 characters made of digits, spaces and + ( ) - . with at least 3 digits. Over a limit is refused with the field named. *(Review 2026-12-24, IMP-346: "spaces" means the space character; a tab or line break in a phone number is refused.)* | must |
| FR-1508 | A **Print or save as PDF** button SHALL open the phone's print dialog with the tabs and buttons hidden (D-020). | should |
| FR-1509 | The export SHALL include `emergency.csv` (field, value) for the latest version and all versions in data.json. | should |
| FR-1510 | Saving SHALL tell other open phones through live sync (D-017). An older version that arrives late SHALL NOT replace a newer one on the screen. | must |

## 4. Non-functional
| ID | Category | Target | Proof |
|---|---|---|---|
| NFR-1501 | Privacy | members only (session required); nothing under /api is cached by the service worker (D-023) | API test |
| NFR-1502 | Accessibility | WCAG 2.2 AA on view and editor | axe |

## 5. Interfaces & data
- Migration 0021 (IF NOT EXISTS, since the 2026-12-10 build already made the table on both hosted databases): table `emergency_info` (`circle_id`, `version`, `data` JSON, `saved_at`, `saved_by`; primary key circle + version; delete refused by trigger).
- `GET /api/emergency` → `{ version, info: {dob, allergies, conditions, notes, contacts:[{name, role, phone}]}, updatedAt, updatedBy, medicines:[{name, kind, doseText, times, asNeeded: {gapHours, maxPerDay} or null}], history:[{at, by, parts}] }`; version 0 when never saved.
- `PUT /api/emergency { version, info }` → the same body; `emergency_conflict` (409) when version is not the latest.

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| Never saved | every typed part "Not added"; medicines still listed; Edit works | FR-1502, FR-1503 |
| Saved with no change | no new version | FR-1505 |
| Two phones save from version 3 | second refused with the first saver's name | FR-1506 |
| Phone "call 911" | refused (needs digits only); "911" accepted | FR-1507 |
| Medicine stopped | leaves the list at once | FR-1503 |
