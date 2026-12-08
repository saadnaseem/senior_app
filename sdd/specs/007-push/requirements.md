# Requirements — 007-push

> Status: approved · Approved under the owner's standing instruction (D-013), 2026-12-06

## 1. Summary
Each member can turn on alerts on their own phone. Alerts arrive as notifications with Snooze 10 min
and End alarm buttons. On iPhone the app must first be added to the Home Screen; the app explains how.

## 2. Links
JTBD 3; D-002, D-015. Roadmap Phase 2, feature 007. Needs 005.

## 3. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-601 | WHEN a member taps Turn on alerts and allows notifications, THE system SHALL register this phone for that member (https push endpoint and keys required). Turn off SHALL remove it. | must |
| FR-602 | THE system SHALL send pushes signed with VAPID and encrypted (aes128gcm), so only that phone can read them; overdue alerts are sent with high urgency and stay on screen. | must |
| FR-603 | WHEN a member taps Send a test alert, THE system SHALL push to that member's phones only. | must |
| FR-604 | THE Alerts screen SHALL say what to do when push is unavailable: iPhone not on the Home Screen (steps), blocked in settings, browser without push, or keys not set up. Today SHALL show "Alerts are off on this phone. Turn them on" while it is off. | must |
| FR-605 | WHEN the push service says a subscription is gone (404/410), THE system SHALL delete it. | must |
| FR-606 | A dose notification SHALL offer Snooze 10 min and End alarm, which act as on Today without opening the app; tapping the notification opens the app. | must |
| FR-607 | The app SHALL be installable (manifest, icons, standalone display). | must |
| FR-608 | WHEN a member signs out on a phone, THE system SHALL first remove that phone's alert subscription, so a signed-out phone receives no more alerts. *(Added 2026-12-07 from code review.)* | must |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-601 | No push library | WebCrypto only in the Worker | review |
| NFR-602 | Secrets | VAPID private key only in Worker secrets | review |

## 5. Interfaces & data
```
POST /api/alerts/push/subscribe    {endpoint, keys:{p256dh, auth}} -> 201
POST /api/alerts/push/unsubscribe  {endpoint} -> {ok}
POST /api/alerts/push/test         -> {sent, failed}
```
push_subscription: id, member_id, endpoint (unique), p256dh, auth, created_at, last_ok_at.
Secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`node scripts/vapid.mjs`). Code `push_not_ready`.
Push payload: `{title, body, urgent, tag, dose:{itemId, at}|null, url}`.

## 6. Edge cases
| Case | Expected | Req |
|---|---|---|
| Same phone signs in as someone else | subscription moves to the new member | FR-601 |
| Notification Snooze while signed out | opens the app instead | FR-606 |
| Member removed | their phones stop getting alerts | FR-601 |

## 7. Out of scope
Offline caching of the app (live data only), SMS, phone calls.
