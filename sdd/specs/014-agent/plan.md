# Plan — 014-agent

> Status: approved, 2026-12-14

## 1. Approach
- **Spike first (TG-1400).** Confirm on the test app (seniorapp-test) that the Claude app connects to a
  Worker MCP server with OAuth before building the rest. Proposed libraries, both from Cloudflare and
  free: `agents` (`createMcpHandler`, stateless Streamable HTTP, no Durable Object per session) on
  `@modelcontextprotocol/sdk`, and `@cloudflare/workers-oauth-provider` for OAuth 2.1, dynamic client
  registration and PKCE. The OAuth provider needs a KV namespace (`OAUTH_KV`) for grants and tokens;
  if wrapping the Hono app with it gets in the way of the existing middleware, fall back to our own
  small OAuth routes on D1 (hashes only, as sessions). Record the outcome in decisions.md.
- **One path for writes.** The tools do not call the HTTP routes. The dose, Give all, reading and undo
  logic in `src/worker/routes/{today,measurements}.ts` moves into functions in `src/worker/lib/` that
  take `(env, circle, member, via, input)` and return the result or an `AppError`. The routes and the
  tools both call them, so checks (FR-218, FR-273, FR-276, FR-1305/1306, D-018) cannot drift.
- **Names and times are pure.** `src/shared/agent.ts`: match a name against items (FR-1420), read a
  local time in Dad's zone through `tz.ts` (FR-1421), pick a period's doses (FR-1413/1414), and word
  each answer (FR-1430). Unit-tested without the Worker.
- **Auth.** A connection is a member. The MCP handler resolves token → connection → member → circle,
  checks `agents_enabled`, `revoked_at` and `member.removed_at` on every call (FR-1405). No cookie,
  so the Origin check in `index.ts` does not apply to `/mcp`; the bearer token is the only credential.
- **Via.** `via` columns record the client name; the history, activity and export readers show it.
- Time from `clock.ts`; errors as `AppError`, turned into MCP tool errors at the edge.

## 2. Task groups
### TG-1400 — Spike [satisfies: FR-1402, NFR-1404]
- [x] one `get_day` tool and OAuth for the signed-in member, deployed to the test app (2026-12-14, version 9be035ee)
- [x] whole flow checked locally: 401 challenge, metadata, registration, Allow, Cancel (access_denied), PKCE token, initialize, tools/list, get_day, wrong token refused
- [ ] connected from the Claude app to the test app (owner)
- Result: `@cloudflare/workers-oauth-provider` wraps the Hono app as its default handler without
  touching the existing middleware, so no fallback is needed. One provider per origin (the resource
  URL must match the address). The `agents` package is not needed: the MCP SDK's
  `WebStandardStreamableHTTPServerTransport`, stateless with JSON answers, runs in the Worker as is.
  Without `OAUTH_KV` bound (Dad's app) the Worker serves exactly what it did before.
### TG-1409 — Safety layer, before any write tool [satisfies: FR-1401, FR-1405, FR-1434, FR-1435; parts of FR-1402, FR-1403, FR-1411] (IMP-281, IMP-282)
- [x] migration 0020; `src/worker/lib/agents.ts`: is this connection alive, count a tool call
- [x] `/mcp`: the connection, member, PIN and setting checked in D1 on every call; tool errors with code and words
- [x] token endpoint: `tokenExchangeCallback` refuses a dead connection with `invalid_grant`, which also deletes the grant.
  `refreshTokenTTL` set to 90 days: the library's default for the first refresh token is 30
- [x] registration counters in front of the library; only 014's own addresses go through it
- [x] Family → AI assistants: the switch, how to connect, the list with Disconnect
- [x] `get_day`: real dates only, as-needed limits and last dose, wording
- The page's policy leaves out `form-action`: Chrome applies it to the redirect after the form, which goes to the
  assistant's own address, so it would block Allow. The page escapes everything the client sent and allows no script.
### TG-1401 — Data [satisfies: FR-1404, FR-1423, FR-1431, NFR-1406]
- [x] migration 0028 (IMP-362): `agent_request`, `agent_connection_id` on readings; `via` is 017's column
- [ ] `member.is_recipient`, `agent_code` (parked with Dad's assistant and connect codes)
### TG-1402 — Shared write path [satisfies: FR-1432]
- [x] readings (IMP-362): `createReading` and `removeReading` in `routes/measurements.ts` take a `Writer` (a phone's
  request or an assistant's call); the routes and the tools both call them
- [ ] dose and Give all logic (parked with `mark_doses`)
### TG-1403 — Names, times, wording [satisfies: FR-1413, FR-1414, FR-1420–FR-1422, FR-1430]
- [x] names (`matchItem`), times (`agentTime`), the write answer's line (`agentEntryLine`) (IMP-362)
- [ ] periods and dose wording (parked with `mark_doses`)
### TG-1404 — MCP server and tools [satisfies: FR-1410–FR-1417, FR-1423, FR-1424, FR-1433, FR-1434]
- [x] `log_reading`, `undo_entry`, request ids, dry runs (`src/worker/mcp/writes.ts`, IMP-362)
- [ ] `mark_doses` (parked, owner 2026-12-24)
### TG-1405 — Connecting [satisfies: FR-1402–FR-1406, NFR-1402]
- [ ] OAuth, `/connect` page, connect codes, lockout
### TG-1408 — Dad's own assistant [satisfies: FR-1407–FR-1409] (D-036)
- [ ] `member.is_recipient`; Dad left out of sign-in, the name list, alerts and admin; admin-made codes for Dad; answers in the second person
### TG-1406 — Screens [satisfies: FR-1401, FR-1403, FR-1405, FR-1407, FR-1408, FR-1431, NFR-1405]
- [ ] admin switch, "Connect an AI assistant", "Dad's assistant" (add Dad, make his code), connected list, "via Claude" on rows, History, activity, export
### TG-1407 — Tests
- [ ] unit (agent.ts), API (MCP SDK client against the Worker), e2e (connect page, Settings), then a real connect from the Claude app to the test app

## 3. Risks
| Risk | Mitigation |
|---|---|
| The OAuth library and the Hono app disagree on routing | spike first; own D1 OAuth routes as the fallback |
| The client reads a time in the member's zone, not Dad's | tool descriptions and `get_day` state Dad's zone and local time; answers repeat the time saved "(Dad's time)" |
| An assistant confirms a high-alert dose without asking | tool description tells it to ask; the answer names the medicine and who last gave it; entries show "via Claude" and can be undone |
| Dad's member signs in to the app by mistake, or gets alerts | FR-1407 checks in the sign-in, join, alert and member-list queries, each with a test |
| Refactoring the write path breaks Today | TG-1402 lands alone with the existing API and e2e suites green before any tool is added |
