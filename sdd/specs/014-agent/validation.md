# Validation — 014-agent

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-1401 | CK-1401: off by default; only an admin can turn it on; off refuses every tool and the connect page | ✅ | `tests/api/agents.test.ts` CK-1401 (default off, admin only, every method 403 `agents_off`, connect page at open and at Allow); `tests/e2e/assistants.spec.ts` |
| FR-1402 | CK-1402: the 6th registration from one address in 10 minutes and the 51st in a day refused, nothing in KV; MCP SDK client lists tools over Streamable HTTP after OAuth with PKCE; Claude app connects to the test app | 🟡 | `agents.test.ts` CK-1402: both registration limits, SDK client over Streamable HTTP after OAuth with PKCE. Left: the real Claude app (owner) |
| FR-1403 | CK-1403: signed-in browser sees Allow for its member; signed-out browser takes a connect code; PIN never asked; CSP and no framing; another member at Allow refused | 🟡 | signed-in browser, CSP, framing, changed member: `agents.test.ts` CK-1403, `assistants.spec.ts` (Allow reaches the client under the CSP, in Chrome). Left: connect codes (TG-1405) |
| FR-1404 | CK-1404: stored tokens are hashes; access expires in 1 h; refresh works for 90 days from last use | 🟡 | `agents.test.ts` CK-1404: hashes only, 1 h, 90 days for the first refresh token. Left: the slide on a refresh is the library's `refreshTokenIdleTTL`, set but not timed |
| FR-1405 | CK-1405: member sees own list, admin sees all; disconnect, member removal, a new PIN and switch-off refuse the next call | ✅ | `agents.test.ts` CK-1405 (9 cases: list, Disconnect deletes the grant, KV lag, admin, removed, left, new PIN, reconnect, refresh); `assistants.spec.ts` |
| FR-1406 | CK-1406: code used twice refused; expired refused; 5 wrong codes lock for 10 min | ⏳ | |
| FR-1407 | CK-1407: admin adds Dad; not in the join list, cannot sign in, never admin, no alerts | ⏳ | |
| FR-1408 | CK-1408: only an admin-made code connects Dad; page asks "as Dad himself"; admin can disconnect | ⏳ | |
| FR-1409 | CK-1409: Dad's answers say "you"; insulin and as-needed still need confirming; undo only his own | ⏳ | |
| FR-1410 | CK-1410: exactly four tools; each description states time, names and refusals | ⏳ | |
| FR-1411 | CK-1411: `get_day` today and 30 days back; 31 days and 2026-02-30 refused; as-needed last dose and limits; Dad's zone and local time present | 🟡 | `agents.test.ts` CK-1411, `tests/unit/agent.test.ts` CK-1411: date window, 2026-02-30, zone, as-needed last dose, limits and next time |
| FR-1412 | CK-1412: urine, BP, Other with and without value; app's value rules and words | ⏳ | |
| FR-1413 | CK-1413: items, time and period each select the right doses; period bounds at 04:59/05:00 etc. | ⏳ | |
| FR-1414 | CK-1414: period with insulin, BP check and a numbered Other: only one-tap doses marked, the rest listed | ⏳ | |
| FR-1415 | CK-1415: well early, well late and high-alert refused with the sheet's words; saved with `confirmed` | ⏳ | |
| FR-1416 | CK-1416: as-needed gap and limit refused with FR-1305 words; saved with `confirmed` | ⏳ | |
| FR-1417 | CK-1417: undo own entry keeps it as undone; another member's or a phone's entry refused | ⏳ | |
| FR-1420 | CK-1420: exact wins; unique contains matches; ambiguous and none list names; stopped never matches | ⏳ | |
| FR-1421 | CK-1421: no time = now; HH:MM in Dad's zone across a zone gap; future refused; earlier day "added later"; past D-018 refused | ⏳ | |
| FR-1422 | CK-1422: already-marked named dose unchanged and named; group marks the rest | ⏳ | |
| FR-1423 | CK-1423: same request_id twice saves once and answers the same | ⏳ | |
| FR-1424 | CK-1424: dry run saves nothing, notifies no one, same answer shape | ⏳ | |
| FR-1430 | CK-1430: every answer has the plain line and structured facts; errors are tool errors with code and words | 🟡 | `agent.test.ts` (wording, any day), `agents.test.ts` (error code and words, cause only in the log), for `get_day`; the write tools are not built |
| FR-1431 | CK-1431: "Saad via Claude" on Today, History, activity and export; report shows the name only | ⏳ | |
| FR-1432 | CK-1432: a tool write reaches an open phone in ≤ 3 s; counts in the sweep, summary and BP limit | ⏳ | |
| FR-1433 | CK-1433: no tool can change schedule, members, settings, alerts or PIN, or export | ⏳ | |
| FR-1434 | CK-1434: the 31st call in a minute gets `rate_limited` with seconds | ✅ | `agents.test.ts` CK-1434: 30 sent together pass, the 31st waits 40 s, refused calls write nothing, each connection its own count |
| FR-1435 | CK-1435: with no KV, 404 JSON on every 014 address, nothing in `/api/me`, no button | ✅ | `agents.test.ts` CK-1435: 9 addresses 404 JSON, `/api/me` unchanged, `/api/health` never reaches the library |
| NFR-1401 | timing | ⏳ | |
| NFR-1402 | secrets in rows and logs | 🟡 | `agents.test.ts` CK-1404 reads the KV and D1 rows; a tool failure's log has no token |
| NFR-1403 | free plan, no paid service | ⏳ | |
| NFR-1404 | SDK client; free Claude account on the web; then the Claude phone app | ⏳ | |
| NFR-1405 | axe | 🟡 | `assistants.spec.ts`: axe on AI assistants (off, on, sheet) and the connect page (off, Allow) |
| NFR-1406 | migration | ✅ | `agents.test.ts` NFR-1406: migration 0020 adds one table and one column, default 0 |
