# Plan — 016-many-circles

> Status: approved, 2026-12-23

## 1. Approach
- **The circle comes from the session (D-039).** A session already belongs to one member and a
  member to one circle, so `authenticate` (session.ts) can load the circle with the member in one
  query instead of `getCircle()`'s "first row". No route or client URL changes; the two-tab,
  two-circles case is given up on purpose. The review of 2026-12-20 suggested `/c/<id>` addresses;
  this is the smaller change and keeps every existing link, bookmark and installed app working.
- **Find every single-circle assumption and remove it, in this order:**
  1. `getCircle(db)` (8 call sites: session.ts, alerts.ts sweep, summary.ts, mcp/server.ts,
     setup.ts ×2, routes/alerts.ts ×2) → `circleById(db, id)`; `getCircle` is deleted so a new
     caller cannot compile.
  2. `lastCircle` in session.ts (FR-1623) → dropped; `readAhead` reads after the session lookup, or
     the lookup and the read go out in one `batch`. Re-measure NFR-208.
  3. The sweep and summary take a circle argument; a new driver selects circles with open doses in
     the window (one query over `care_item` + versions + `dose_record`, grouped by circle) and runs
     each inside its own `try`, a few at a time.
  4. `alert_sent` reads gain `circle_id`.
  5. `setup.ts` → `/api/circles` (create, Google session required); `/api/setup/status` goes.
  6. Telegram: `recentGroups` picker → claim codes read from the bot's updates (FR-1622).
  7. MCP: `whoIs` loads the circle by `props.circleId`; server name from the circle.
- **Schema (migration 0018).** `ALTER TABLE … ADD COLUMN` and backfill for the alert tables.
  Dropping `circle.singleton` needs a table rebuild (create new, copy, drop, rename) with foreign
  keys deferred; ids do not change, so child rows are untouched. Rehearsed on a copy of Dad's
  database exported with `wrangler d1 export`, row counts compared (NFR-1604).
- **The leak test is the gate (NFR-1601).** `tests/api/helpers.ts` gains a two-circle fixture. One
  test walks Hono's route table (`app.routes`) and fails if a route has no entry in the isolation
  matrix, so adding a route without an isolation case breaks the build.
- **Start page and `/new`.** Today a fresh deployment shows Setup; after this the signed-out root
  shows the start page (FR-1605). `Setup.tsx`'s form becomes `/new` behind Google.
- **Paid plan (D-040).** Raises D1 queries per invocation from 50 to 1,000 and CPU from 10 ms,
  which the sweep over many circles and the stronger PIN hash (NFR-1607) both need.
- Time from `clock.ts`; errors as `AppError`; `not_found` for foreign ids (FR-1611).

## 2. Task groups
### TG-1600 — Isolation harness first [satisfies: NFR-1601]
- [x] (2026-12-24, §5) two-circle fixture; route-table walker; the matrix starts with every current route marked "todo" and failing only for circles > 1
### TG-1601 — Schema and migration rehearsal [satisfies: FR-1620, FR-1650, NFR-1604]
- [ ] migration 0018; rehearsal script against a copy of Dad's data; row-count report
### TG-1602 — Circle from the session [satisfies: FR-1610, FR-1611, FR-1623, NFR-1603]
- [ ] `circleById`, delete `getCircle` and `lastCircle`, foreign ids → `not_found`; isolation matrix green for the API
### TG-1603 — Sweep, summary, health [satisfies: FR-1630–FR-1632, NFR-1602]
- [ ] circle-finding query, per-circle isolation of failures, load test with 500 seeded circles
### TG-1604 — Lockouts, Telegram, assistant [satisfies: FR-1621, FR-1622, FR-1624]
- [ ] counters, claim codes and unique group, MCP naming and lookup
### TG-1605 — Create, switch, start page [satisfies: FR-1601–FR-1605, FR-1612–FR-1615]
- [ ] `/api/circles`, allow list, limits, consent, `/new`, start page, switcher, hints in links, app name
### TG-1606 — Recover, delete, operator counts [satisfies: FR-1625, FR-1640–FR-1643, NFR-1605, NFR-1607]
- [ ] remove setup code, delete-with-hold and purge in the sweep, unlink and user delete, count logs, PIN hash upgrade
### TG-1607 — Roll-out [satisfies: FR-1650, FR-1651, NFR-1606]
- [ ] test app runs two circles for two weeks; Workers Paid; Dad's admin linked to Google; migrate Dad's app with the owner's go-ahead; real-phone checks (alerts still arrive, nobody signed out)

## 3. Risks
| Risk | Mitigation |
|---|---|
| One unscoped query shows a family another family's chart | TG-1600 before any feature work; `getCircle` deleted, not deprecated; foreign ids are `not_found`; review every `prepare(` once against the matrix |
| The table rebuild damages Dad's live data | rehearsal on an exported copy with row counts; D1 Time Travel as the way back; migrate at a quiet hour in Dad's zone, after the evening doses |
| The sweep misses or delays a dose once there are many circles | per-circle failure isolation; load test; the stale-sweep banner stays; reliability is principle 6 |
| Removing the setup code locks an admin out | FR-1651: no migration until an admin is Google-linked; 018 FR-1833 asks for a second |
| Strangers find the domain and guess PINs | a PIN is useless without a circle's invite link (≥128 bits); counters per circle (FR-1621); sign-up starts `invited` |
| The shared Telegram bot leaks group names between families | FR-1622 replaces the group picker before a second circle exists |
| Free-plan limits stop every family at once | D-040 before the second circle |
| Becoming a health-data service without the paperwork | `invited` launch among known families; privacy page and consent in scope; owner's decision (Q5) gates `open` |

## 4. A database for each circle (2026-12-24, D-048; replaces the schema parts of §1 and TG-1601, TG-1603)

**How.** A SQLite-backed Durable Object per circle: Cloudflare's small private database with its own
code beside it. The app already runs one per circle for live updates (`CircleHub`). It is on the free
plan, holds far more than a family will write, can be restored to any minute of the last 30 days on
its own, and a new one needs no deploy.

| Other ways | Why not |
|---|---|
| Shared database with `circle_id` (D-038) | one forgotten filter shows a family another's chart; the owner asked for separate |
| A D1 database per circle | the Worker reaches a database through a binding set at deploy, so each new family needs a deploy; the free plan stops at 10 |
| A Worker and database per family | same, plus secrets, Google redirect address and updates for each |
| A file in the family's Google Drive | wide Google permission, slow, no safe way for two phones to write at once, reminders stop if access is withdrawn |

**Shape.** Worker: check the cookie's signature, read the circle from it, pass the request on. Circle
object: runs today's Hono app with `env.DB` replaced by a thin stand-in with D1's own calls
(`prepare`, `bind`, `first`, `all`, `run`, `batch`), so about 130 queries stay as written. The
directory stays in D1. Cookies made before the move carry no circle and mean Dad's.

### TG-1610 — Spike [FR-1660, FR-1664, FR-1666, NFR-1603] · go or no-go
- [x] (2026-12-24, §5) the stand-in, all migrations and today's API tests running inside one object
- [ ] speed of Today and a dose tap from Dad's location and from the US against now (D-024 chose the current placement for this)
- [ ] on the test app: restore one circle to an hour ago; check whether an erased one can still be restored by the provider, for the wording on `/privacy`
### TG-1611 — Directory, routing, sessions [FR-1661–FR-1663]
### TG-1612 — Updates and sweep [FR-1664, FR-1665]
- [ ] the test app's circles update first, then one real circle, then the rest
### TG-1613 — Move Dad's circle [FR-1650, FR-1666] (after TG-1607's two weeks, owner's go-ahead)
- [ ] rehearse on an exported copy; quiet hour after the evening doses; writes paused; copy; counts compared; way back is to point at the old database, only until the first new entry
### TG-1614 — Delete, restore command, privacy wording [FR-1667, FR-1668]

**Tests.** Unit: the D1 stand-in gives the same answers as D1 on the same calls, a failing `batch`
changes nothing. API: every existing test runs inside a circle object; the two-circle route walker;
a cookie re-signed for circle B with A's session refused; directory columns checked against FR-1661's
list; a migration that throws leaves the data and the other circle working; circle A's sweep throws
and B's reminder still goes. By hand on the test app: restore (it cannot run locally), speed, move.

**Do:** put isolation tests before features; keep one admin's recovery path working at every step;
export before every move. **Do not:** put a name or reading in the directory "for speed"; build an
operator screen that opens a chart; match people by email; move Dad before two test circles have run
for two weeks.

## 5. Trial result, local part (2026-12-24, TG-1610 and TG-1600)

**Recommendation: go, on condition.** Everything that can be tried on one computer works, with no
query or migration changed. Do not start moving any family until the two parts that need the test
app pass: speed from Karachi and the US, and restoring one circle. The owner decides (D-048).

### What passed
| Check | Result |
|---|---|
| The stand-in (`src/worker/lib/circleDb.ts`) against local D1, same calls | same rows, change counts, row ids, bound values and error words; a failing `batch` changes nothing wherever it fails |
| All 21 migrations inside one object | same schema as D1; an object at any earlier version catches up and keeps its rows; one that throws leaves data and version as they were and another circle works |
| Today's API tests with the app inside one object (`npm run test:object`) | 468 of 470 pass, none edited; the 2 skipped are below |
| Every route tried by one family with the other's ids (NFR-1601) | with a database each: nothing shown, changed or messaged, except the two Telegram gaps below |
| One family's sign-in at the other's database (FR-1662) | 401 on every signed-in route, nothing changed |
| Sweep, evening summary, PIN lockout, live updates, assistant tool | each family only its own; a sweep that throws for A leaves B's reminder on time |

`npm test` still runs the app on D1, which stays the only path the app uses: nothing imports the
stand-in. In `test:object`, requests made with the usual bindings run wholly inside the object. Tests
that call the sweep or the OAuth entry directly, or query the database themselves, reach the same
database from outside, one call at a time.

### What did not fit
No query and no migration. Two tests cannot run there as written:
- **NFR-1301 (migration 0015)** uses a Cloudflare test helper that accepts only a real D1. The upgrade
  from every version is tested on the object instead.
- **001 FR-040, two admins removing each other at once.** On D1 the loser gets `last_admin` (409). In
  an object the first request finishes before the second is signed in, so the loser is already signed
  out (401). The rule holds, one admin is left, and `tests/api/circle-object.test.ts` keeps it.

### Known gaps the isolation test marks
| Gap | Database each | One shared database | Closed by |
|---|---|---|---|
| "Find my group" lists other families' Telegram groups | gap | gap | FR-1622, TG-1604 |
| Any Telegram group id is accepted, so one family could message another's group | gap | gap | FR-1622, TG-1604 |
| Every assistant is told the server is "Dad's care chart" | gap | gap | FR-1624, TG-1604 |
| `getCircle` takes the first circle: the second family sees and edits the first one's chart, and gets no reminders | closed | gap | FR-1660, TG-1611 |
| A phone's alert address is unique across all families, so subscribing one takes the row | closed | gap | FR-1660 |
| Wrong PINs from one network pause joining for every family | closed | gap | FR-1660 |
| A Google account (018) belongs to one member across all families: linking it in a second one is refused and names the first one's member; signing in opens the first | closed | gap | FR-1660, FR-1612 |

The first three need work before a second family joins, whichever database design is chosen. A gap
that closes fails the test too, so its mark is removed. The shared database is a test fixture with
the one-circle rule lifted; it is what FR-1663 calls the second lock, and today that lock is weak.

### Speed on this computer
`node scripts/circle-trial/measure.mjs 200`: one local Worker (`wrangler dev`), the same app and the
same made-up chart (10 items, 20 doses a day, 240 readings) on local D1 and inside an object, requests
one at a time, the two sides taking turns to go first. Four runs of 200 rounds, range of each run's
figure, ms:

| | D1 p50 | Object p50 | D1 p95 | Object p95 |
|---|---|---|---|---|
| Today | 10.9–12.1 | 9.8–11.0 | 17–42 | 14–34 |
| Dose tap | 7.6–8.4 | 6.5–7.4 | 13–27 | 11–26 |
| Undo | 7.0–7.5 | 5.9–6.5 | 12–32 | 10–30 |

The object was about 1 ms faster at the median in every run. The computer was very busy with other
work, so p95 is noise: in one run of the four D1's was the lower one for a dose tap. All migrations took 17 to 28 ms on a new object; the
database was 276 KB empty and 444 KB after the run.

**This does not settle NFR-1603.** Local D1 is itself a Durable Object on the same computer, so there
is no distance in these numbers. For the same reason the comparison above says less about hosted D1.
Expected but not measured: queries stop crossing the network, so a request pays the distance once.

### Risks and what to change in the design
| Finding | What to do |
|---|---|
| An object stays where it was first opened; a location hint counts only on the very first call and is best effort (Cloudflare docs) | give the hint `wnam` on creation (D-024), in one function that is the only way to open a circle; measure before moving Dad |
| Dad's `CircleHub` already exists, so its place is already fixed and unknown | keep the data in a new object, not in the hub |
| Restore does not work locally, and the docs do not say if an erased object can be restored | test app, before `/privacy` is worded (FR-1666, FR-1668) |
| FR-1661's list leaves out things counted before the circle is known: assistant registrations (`agent-register:*`), and the last sweep for `/api/health` | decide in TG-1611 whether the directory may hold these two; neither is health data |
| An assistant's token names its circle inside the OAuth grant, in KV shared by all families | TG-1611: open the circle from the grant, then check the connection there, as now |
| One object handles one request's work at a time; a stronger PIN hash (NFR-1607) holds up that family while it runs | fine for a family; measure with NFR-1607 |
| The object needs the migrations inside the Worker's bundle; the trial passes them in | TG-1612: a build step, and a test that the bundled list equals `migrations/` |
| Dad's move copies rows between two kinds of database | the fixture already copies two families' rows with ids kept; TG-1613 still needs its own rehearsal |
| Free plan: 100,000 rows written a day and 5 GB in all, shared by every family (Cloudflare docs) | D-040 (paid plan) before the second family, as decided |

### Not tried here
Speed from real places, restore, erase then restore, hosted limits, the real cron over many objects,
sockets held open across a deploy, and moving any real data. No deploy was made and no real
database was read.
