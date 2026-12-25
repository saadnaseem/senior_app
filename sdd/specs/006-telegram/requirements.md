# Requirements — 006-telegram

> Status: approved · Approved under the owner's standing instruction (D-013), 2026-12-06

## 1. Summary
Every alert from 005 also goes to the family's Telegram group through one bot. An admin connects
the group from the Alerts screen without copying any ids.

## 2. Links
JTBD 3; D-002 (alerts via Telegram group + web push). Roadmap Phase 2, feature 006. Needs 005.

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-501 | WHEN an admin taps Find my group, THE system SHALL list the groups the bot has recently seen messages in (private chats excluded). | must |
| FR-502 | WHEN an admin picks a group, THE system SHALL save it and send a test message there (and only there: not to members' phones), reporting whether it arrived. | must |
| FR-503 | WHEN a Telegram send fails, THE system SHALL retry up to 3 times (not on 400/401/403, nor after a timeout or 429: see 005 FR-414), record the last error, show it on the Alerts screen, and carry on with push. | must |
| FR-504 | Only admins SHALL connect or disconnect the group; everyone sees which group is connected. | must |
| FR-505 | Each alert SHALL end with a link to the app. | should |
| FR-506 | (D-030, competitor scan 2026-12-13) WHILE a Telegram group is connected and the evening summary is on, THE system SHALL send one summary of the care day to the group at the summary hour in the recipient's time zone (default 9:00 PM), at most once per care day, even if two sweeps run at once. | must |
| FR-507 | THE summary SHALL say, in plain words and the app's number format: the doses so far ("5 of 6 given · 1 skipped"), each skipped dose with its reason, each dose not marked by name and time, doses still to come today, the BP readings (latest first, "132/84 at 9:10 AM", and how many), the urine total and count, and each Other item's entries ("Blood sugar 123 mg/dL at 8:05 AM"; an entry with no number says its note, "Note: Ate little at lunch at 2:10 PM", 004 FR-351), then the app link (FR-505); over Telegram's 4,096 characters, whole lines are dropped from the end and "… more in the app" added. Lines with nothing to say are left out; a day with nothing logged says "Nothing was logged today." It SHALL NOT judge readings (004 FR-309). | must |
| FR-508 | An admin SHALL turn the summary on or off and pick its hour (whole hours, 6 PM to 11 PM) on the Alerts screen; everyone sees whether it is on and when. | must |
| FR-509 | A failed summary send SHALL be recorded like an alert (FR-503) and retried on the next sweeps until 1 hour after the summary hour; it is never sent twice. *(Review 2026-12-24, IMP-357: the recorded error starts with its time, as FR-503.)* | should |
| FR-510 | (audit 2026-12-13, IMP-185, IMP-170, IMP-179) Disconnect group SHALL ask first in a sheet that names the group and says what stops, with Cancel focused. Notes on FR-507: a dose marked before its time is counted; an unmarked dose is "Not marked" only once it is overdue (30 minutes), before that it is listed under "Due now:"; Other items are grouped by item, not by name. Note on FR-509: a failure while building the text releases the day's claim too. | must |
| FR-511 | (IMP-271) WHILE no bot is set up for the app, THE Alerts screen SHALL NOT tell anyone to connect a group: the "Nobody will be alerted" card ends at "Turn on alerts on at least one phone below." and the Telegram card says "Telegram alerts are not set up for this app yet." | should |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-501 | Secrets | bot token only in Worker secrets; never returned or logged | review |
| NFR-502 | (IMP-249) Error text | the bot token is replaced with `***` in any error before it is stored, logged or returned | API test |

## 5. Interfaces & data
```
GET    /api/alerts/settings            -> {telegram:{botReady, chatTitle, lastError}, push:{publicKey, myDevices}}
GET    /api/alerts/telegram/groups     (admin) -> [{id, title}]
POST   /api/alerts/telegram            (admin) {chatId, chatTitle} -> {ok, error}
DELETE /api/alerts/telegram            (admin) -> {ok}
```
circle + telegram_chat_id, telegram_chat_title, telegram_last_error, app_url. Secret `TELEGRAM_BOT_TOKEN`.
Code `telegram_not_ready` when the secret is missing.

## 6. Out of scope
Replying to the bot to mark doses; one-to-one Telegram messages.
