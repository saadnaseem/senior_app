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
| FR-503 | WHEN a Telegram send fails, THE system SHALL retry up to 3 times (not on 400/401/403), record the last error, show it on the Alerts screen, and carry on with push. | must |
| FR-504 | Only admins SHALL connect or disconnect the group; everyone sees which group is connected. | must |
| FR-505 | Each alert SHALL end with a link to the app. | should |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-501 | Secrets | bot token only in Worker secrets; never returned or logged | review |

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
