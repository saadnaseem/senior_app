# Validation — 016-many-circles

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-1601 | CK-1601: Google session creates a circle and is its linked admin; PIN session and signed-out refused; setup code creates nothing | ⏳ | |
| FR-1602 | CK-1602: `invited` refuses an unlisted account, accepts a listed one (case and dots as typed by Google); `open` accepts any; starts `invited` | ⏳ | |
| FR-1603 | CK-1603: 4th circle by one account refused; 21st member refused | ⏳ | |
| FR-1604 | CK-1604: no tick, no circle; time and page version stored | ⏳ | |
| FR-1605 | CK-1605: start page names no circle; "Start a chart" hidden when not allowed | ⏳ | |
| FR-1610 | CK-1610: a circle id in the body, a header or the query changes nothing; the session's circle is used | ⏳ | |
| FR-1611 | CK-1611: circle B's item, dose, reading, member, request and connection ids answer `not_found` to circle A | ⏳ | |
| FR-1612 | CK-1612: account in two circles sees the switcher and "Whose chart?"; switching ends the old session | ⏳ | |
| FR-1613 | CK-1613: hint for own other circle asks to switch; unknown hint ignored; hint is not the circle id | ⏳ | |
| FR-1614 | CK-1614: one manifest; name has no "Dad" | ⏳ | |
| FR-1615 | CK-1615: second invite link on a signed-in phone asks before leaving | ⏳ | |
| FR-1620 | CK-1620: schema check lists every table with `circle_id` or its scoped parent; alert tables carry it | ⏳ | |
| FR-1621 | CK-1621: locking circle A's PIN leaves circle B joinable; no `setup:all` row | ⏳ | partly: holds with a database each, known gap when shared (`tests/api/isolation.test.ts`) |
| FR-1622 | CK-1622: no group list endpoint; `/connect CODE` connects once; second circle claiming the same group refused; expired code refused | ⏳ | |
| FR-1623 | CK-1623: after a request for circle A, a request for circle B on the same instance reads only B (spy on queries) | ⏳ | |
| FR-1624 | CK-1624: assistant tools for A never return B; server name uses the circle's recipient | ⏳ | partly: the tool returns only its own family; the server name is a known gap (`tests/api/isolation.test.ts`) |
| FR-1625 | CK-1625: no operator route; count logs hold no names | ⏳ | |
| FR-1630 | CK-1630: two circles in different zones each get their reminder, overdue and summary at their own times; a failing Telegram group in A does not stop B | ⏳ | partly: two zones, sweep and summary, with a database each (`tests/api/isolation.test.ts`) |
| FR-1631 | CK-1631: idle minute query count equal for 1 and 500 circles | ⏳ | |
| FR-1632 | CK-1632: health per deployment; Alerts screen shows own circle's delivery only | ⏳ | |
| FR-1640 | CK-1640: setup-code recovery route gone; Google sign-in gets the admin back | ⏳ | |
| FR-1641 | CK-1641: delete needs a Google admin and the typed name; circle closed at once for all; undo within 30 days; purge after erases every row, connection and subscription | ⏳ | |
| FR-1642 | CK-1642: unlink and user delete; entries keep the name | ⏳ | |
| FR-1643 | CK-1643: idle circle appears in the counts; nothing deleted | ⏳ | |
| FR-1650 | CK-1650: migrated copy of Dad's data: same ids, sessions still valid, alerts still deliver, assistant connection still works | ⏳ | |
| FR-1651 | CK-1651: migration script refuses to run with no Google-linked admin | ⏳ | |
| NFR-1601 | route-table walker with the two-circle matrix; fails on an uncovered route | ⏳ | harness done 2026-12-24 (TG-1600): `tests/api/isolation.test.ts` and `tests/support/isolation-matrix.ts`; stays open until its marked gaps close |
| NFR-1602 | load test, 500 circles | ⏳ | |
| NFR-1603 | timing before and after | ⏳ | local only: plan §5; real places not measured |
| NFR-1604 | row counts before and after | ⏳ | |
| NFR-1605 | logs | ⏳ | |
| NFR-1606 | plan and dependency check | ⏳ | |
| NFR-1607 | iterations; upgrade on next correct PIN | ⏳ | |
| NFR-1608 | axe | ⏳ | |
| FR-1660 | CK-1660: two circles write; each database holds only its own rows | ⏳ | trial only: `tests/api/isolation.test.ts`, not in the app yet |
| FR-1661 | CK-1661: directory columns equal the allowed list; no recipient name after a full test day | ⏳ | |
| FR-1662 | CK-1662: circle B in the cookie with A's session refused; one database opened per request | ⏳ | partly: A's sign-in refused at B's database on every signed-in route (`tests/api/isolation.test.ts`); the cookie does not name a circle yet |
| FR-1663 | CK-1663: route walker still runs and still fails on an uncovered route | ⏳ | `tests/api/isolation.test.ts`, "the route walker" |
| FR-1664 | CK-1664: a throwing migration keeps old data, stops only that circle, logs an alert | ⏳ | partly: `tests/unit/circle-db.test.ts`; the operator alert is not built |
| FR-1665 | CK-1665: A's sweep throws, B's reminder arrives on time | ⏳ | trial only: `tests/api/isolation.test.ts` |
| FR-1666 | CK-1666: one circle restored to an hour ago on the test app; the other unchanged | ⏳ | |
| FR-1667 | CK-1667: after erasing, database empty and no directory row | ⏳ | |
| FR-1668 | CK-1668: `/privacy` names the operator | ⏳ | |
