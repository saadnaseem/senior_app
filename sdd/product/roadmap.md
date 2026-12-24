# Roadmap — the WHEN

Status: approved · Last updated: 2026-12-06

## 1. Current phase

Phases 1 and 2 built: 001–004 (care circle, schedule, Today with live sync, BP and urine) and 005–007 (reminders, Telegram, phone alerts). Phase 3 built: 008 history, 009 trends, 010 doctor report. Deployed to Cloudflare on 2026-12-06. 011 data export and 012 "Other" items (owner requests) built. Next: deploy them, then the real-phone checks.

## 2. Phases and features

### Phase 1 — Shared live checklist (walking skeleton)
Exit: two phones in the circle see the same Today screen, and marking insulin given on one shows on the other within 3 s.

| # | Feature | Size | Serves |
|---|---|---|---|
| 001 | Care circle: create, invite link, join with name + PIN, member list | M | JTBD 1, 2 |
| 002 | Schedule: care items (insulin, medicine, BP check) with daily times in Dad's time zone; anyone can edit, changes logged | M | JTBD 1 |
| 003 | Today screen: occurrences as pending / due / overdue / given / skipped; one-tap mark given, undo, who + when; live sync | L | JTBD 1, 2 |
| 004 | Measurements: BP reading entry; urine volume entries with running daily total | M | JTBD 4 |

### Phase 2 — Reminders and escalation
Exit: an unmarked insulin dose produces a reminder at the due time and a whole-family alert after the grace period, on Telegram and push.

| # | Feature | Size | Serves |
|---|---|---|---|
| 005 | Reminder + escalation engine (cron sweep, grace period, repeat until resolved) | M | JTBD 3 |
| 006 | Telegram group alerts | S | JTBD 3 |
| 007 | Web push + install-to-home-screen flow | M | JTBD 3 |

### Phase 3 — History and doctor report
Exit: a printable summary for any date range matches the logged data.

| # | Feature | Size | Serves |
|---|---|---|---|
| 008 | History: browse past days, correct entries with audit trail | M | JTBD 5 |
| 009 | Trends: BP, urine total and adherence charts over 7/30/90 days | M | JTBD 5 |
| 010 | Doctor report: printable / PDF summary | S | JTBD 5 |
| 011 | Export: all data as a ZIP of CSV tables (owner request, after Phase 3) | S | JTBD 5 |
| 015 | Emergency info: allergies, conditions, medicines from the schedule, contacts to call (owner's feature audit 2026-12-10) | S | — |
| 012 | Other items: anything to track, optional unit and times (owner request) | M | JTBD 1, 4, 5 |
| 014 | AI assistant connector (MCP): log readings and doses by talking (owner request) | M | JTBD 1, 4 |

## 3. Sequencing

001 → 002 → 003 → 004 (each needs the previous). 005 needs 003. 006 and 007 need 005 and are
independent of each other. Phase 3 needs only Phase 1 data. Deploy to Cloudflare at the end of
Phase 1 so the family starts using it while Phase 2 is built.

## 4. Milestones

None fixed.

## 5. Not now

| Deferred | Why | Revive when |
|---|---|---|
| Email alerts | Telegram + push cover it | A member can use neither |
| Insulin units | Owner chose given / not given | Doctor asks for doses in units |
| Fluid intake vs output balance | Owner chose output only | Doctor asks for balance |
| On-duty rota (who gets the first reminder) | v1 reminds the whole group, then escalates louder | Alerts feel noisy |
| Multiple care recipients / families | One circle is the mission | A second family wants it |
| Other languages | English only chosen | Caretaker needs it |
| Out-of-range reading warnings | "Record, don't advise" | Doctor supplies thresholds |

## 6. Open product questions (not blocking Phase 1)

- Reminder wording and repeat interval for overdue items (default: every 15 min, max 2 hours).
- Does Dad want his own read-only view on a tablet at home?
- Care day start hour for the urine total (default midnight).
