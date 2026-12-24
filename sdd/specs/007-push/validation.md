# Validation — 007-push

> Status: approved under D-013, 2026-12-06 · Results filled 2026-12-06 (passing; MV-71/72 need real phones)

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-601 | CK-53 | ✅ | http endpoint refused; subscribe/unsubscribe counted |
| FR-602 | CK-61 | ✅ | payload decrypts with an independent RFC 8291 decoder; JWT verifies, aud = push origin, 12 h expiry |
| FR-603 | CK-53 | ✅ | test push reaches only the caller's phone, no Telegram |
| FR-604 | CK-54 | ✅ | e2e: Today nudge → Alerts shows Turn on alerts; iPhone steps reviewed |
| FR-605 | CK-52 | ✅ | 410 deletes both subscriptions |
| FR-606 | MV-71 | ⏳ | real phone: Snooze from the notification |
| FR-607 | MV-72 | ⏳ | real phone: Add to Home Screen opens standalone |
| FR-613 | CK-613 | ✅ | review.spec.ts: Alerts card has the due tint, 6px left rule and one icon; improvements.spec.ts CK-56 nobody-alerted card as status; axe clean |
| FR-614 | CK-614 | ✅ | join.spec.ts: joining as a new member shows "Get alerts on this phone?" with Turn on alerts; Not now opens Today; axe clean |
| FR-615 | CK-615 | ✅ | push-allow.test.ts: the four services pass; localhost, IP literals, look-alike hosts, other ports, user info and http are refused; subscribe 400 for another host; unsubscribe takes any endpoint |
| FR-616 | CK-616 | ✅ | api review-dec11.test.ts: coverage.who names each member with a subscription and their phone count |
| FR-602 (IMP-240) | CK-414 | ✅ | alerts-delivery.test.ts: a reminder push carries `Urgency: high`. Arrival on a sleeping phone: MV-71, the owner's check |
| FR-616 (IMP-244) | CK-616, CK-511 | ✅ | alerts-delivery.test.ts: not receiving after 5 alerts in a row, retries not counted, out of the counts, back after a success or new keys (not by opening Alerts); improvements.spec.ts: shown on the screen, axe |
| FR-613 (IMP-255) | CK-613 | ✅ | app-safety.test.ts: a failed subscribe leaves alerts off, a refusal counts as off, no connection does not; app-web-dec23.spec.ts: Today shows the amber card after a 500 |
| NFR-601 | OS-71 | ✅ | no push dependency in package.json |
| NFR-602 | OS-71 | ✅ | private key only read in vapidOf |

| Check | Proves | File |
|---|---|---|
| CK-61 | encryption round trip and VAPID signature | tests/unit/webpush.test.ts |
| CK-53 / CK-52 | routes, test push, gone cleanup | tests/api/alerts.test.ts |
| CK-54 | e2e Alerts screen and nudge, axe | tests/e2e/today.spec.ts |
| MV-71 | manual: Android Chrome and iPhone Home Screen app receive an alert; Snooze and End buttons work | after deploy |
| MV-72 | manual: install from the browser; icon and standalone window | after deploy |

## IMP-294 checks named for their requirement (2026-12-23)

| ID | Check | Status | Evidence |
|---|---|---|---|
| FR-604 | CK-604 | ✅ | tests/e2e/clock.spec.ts: no push, iPhone in Safari, blocked, keys not set up: each says what to do |
| FR-606 | CK-606 | ✅ | sw-alerts.test.ts: Snooze and End act without opening the app; signed out or offline it opens. A real phone: MV-71 ⏳ |
| FR-607 | CK-607 | ✅ | tests/e2e/clock.spec.ts: manifest, standalone, icon sizes. A real phone: MV-72 ⏳ |
| FR-608 | CK-608 | ✅ | tests/e2e/clock.spec.ts: unsubscribe on the server, then on the phone, then sign-out |
| FR-611 | CK-611 | ✅ | sw-alerts.test.ts: new one registered, old one dropped |
| FR-614 | CK-25 | ✅ | tests/e2e/clock.spec.ts: offered before Today; Not now goes on |
| NFR-602 | CK-294c | ✅ | req-ids.test.ts |
