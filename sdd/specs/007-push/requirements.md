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
| FR-601 | WHEN a member taps Turn on alerts and allows notifications, THE system SHALL register this phone for that member (https push endpoint and keys required). Turn off SHALL remove it. *(Review 2026-12-24, IMP-357: a phone already registered to another member moves to this one only when the keys sent are the keys it has; otherwise `invalid_input` and nothing changes.)* | must |
| FR-602 | THE system SHALL send pushes signed with VAPID and encrypted (aes128gcm), so only that phone can read them; every alert is sent with `Urgency: high`, so a sleeping phone is woken for the reminder too (IMP-240); overdue alerts stay on screen. | must |
| FR-603 | WHEN a member taps Send a test alert, THE system SHALL push to that member's phones only. | must |
| FR-604 | THE Alerts screen SHALL say what to do when push is unavailable: iPhone not on the Home Screen (steps), blocked in settings, browser without push, or keys not set up. Today SHALL show "Alerts are off on this phone. Turn them on" while it is off. | must |
| FR-605 | WHEN the push service says a subscription is gone (404/410), THE system SHALL delete it. | must |
| FR-606 | A dose notification SHALL offer Snooze 10 min and End alarm, which act as on Today without opening the app; tapping the notification opens the app. | must |
| FR-607 | The app SHALL be installable (manifest, icons, standalone display). | must |
| FR-608 | WHEN a member signs out on a phone, THE system SHALL first remove that phone's alert subscription, so a signed-out phone receives no more alerts. *(Added 2026-12-07 from code review.)* | must |
| FR-609 | WHEN a member signs out, THE server SHALL also delete the subscription the phone names in the sign-out request (`POST /api/logout {endpoint?}`), so the phone stops getting alerts even if the phone's own unsubscribe call failed. (improvements IMP-014) | must |
| FR-610 | WHEN the Alerts screen opens and the browser has a subscription, THE system SHALL send it to the server again (the subscribe call is an upsert), so a phone that says "on" is always on the server's list for the signed-in member. (IMP-014) | must |
| FR-611 | WHEN the browser replaces a push subscription (`pushsubscriptionchange`), THE service worker SHALL register the new one and drop the old one. (IMP-014) | should |
| FR-612 | THE Alerts screen SHALL say how many phones in the circle get alerts and whether the Telegram group is connected; IF no phone and no group would get an alert, it SHALL say in a red warning "Nobody will be alerted when a dose is late". An admin SHALL be able to send a test alert to everyone (all phones and the group). (IMP-013) | must |
| FR-613 | (improvements IMP-077, review 2026-12-09) WHILE alerts are off on this phone, Today and the Alerts screen SHALL show the same amber attention card (due tint, a 6px amber rule on the left, warning icon, dark amber text): "Alerts are off on this phone." with "Turn on alerts". The "Nobody will be alerted" coverage warning (FR-612) uses the same amber card, not red: red stays for overdue doses. *(Amended 2026-12-23, IMP-255:)* a phone counts as on only when the server has its subscription. IF saving it fails while turning alerts on THEN the new browser subscription SHALL be dropped again. Today SHALL send the subscription once per launch, after the doses are on screen; IF the server refuses it, this phone counts as off (the card shows). No connection is not a refusal: the last known state stays and it is tried again. | must |
| FR-614 | (review finding 6) WHEN someone has just joined on a phone that can get alerts and has them off, THE app SHALL show "Get alerts on this phone?" with Turn on alerts and Not now before Today. An iPhone not yet on the Home Screen SHALL be told how to add it. Any other phone goes straight to Today. | should |
| FR-615 | (audit 2026-12-10 M-3, IMP-131) THE system SHALL accept a push subscription only when its endpoint is on a browser push service (fcm.googleapis.com, updates.push.services.mozilla.com, web.push.apple.com and *.push.apple.com, *.notify.windows.com) over https on the standard port with no user name, and SHALL refuse any other (localhost, IP addresses, other hosts) with a validation error. Turn off SHALL still remove any endpoint. Phones already subscribed keep their subscription; a check before sending waits until the owner has seen which hosts are stored. | must |
| FR-616 | (independent analysis 2026-12-11, IMP-161) "Who gets alerts" SHALL list by name the people whose phones have alerts on (with the number of phones when more than one), and say that anyone not listed gets none on their phone. For each phone it SHALL say when an alert was last sent to it (accepted by the push service; the app cannot know that it rang). A phone that failed 5 alerts in a row (a retry of the same alert is not counted again) SHALL be shown as not receiving and left out of the counts of FR-612, until an alert to it succeeds or it is turned on again with new keys; alerts are still tried on it. (IMP-244) | should |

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
push_subscription: id, member_id, endpoint (unique), p256dh, auth, created_at, last_ok_at, fail_count, last_error_at (0016, FR-616).
`GET /api/alerts/settings` coverage.who: `[{name, phones, devices:[{lastSentAt, notReceiving}]}]` (phones = those receiving).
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
