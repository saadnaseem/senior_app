# Decisions — append-only log

| # | Date | Decision | Alternatives considered | Consequence |
|---|---|---|---|---|
| D-001 | 2026-12-06 | Access by invite link + name + family PIN | Email magic link; Google sign-in | Zero friction for caretaker; identity is self-declared, so the PIN and link must be rotatable |
| D-002 | 2026-12-06 | Alerts via Telegram group + web push in v1; email deferred | SMS, WhatsApp, Slack, email | Free; owner must create a Telegram bot; iPhone users must add the app to the home screen for push |
| D-003 | 2026-12-06 | Only caretaker and family log; Dad does not operate the app | Dad logs too | UI optimised for helpers; optional read-only view later |
| D-004 | 2026-12-06 | Missed items: remind at due time, escalate to whole circle after a grace period | Alert everyone at once; passive overdue only | Needs a reliable minute-level scheduler and an on-screen health indicator |
| D-005 | 2026-12-06 | Insulin recorded as given / not given only | Units + glucose; full diabetes log | Simplest logging; no glucose history for the doctor until revisited |
| D-006 | 2026-12-06 | Urine: each volume logged, app computes the daily total | Intake + output; single daily number | Totals depend on a defined care day in Dad's time zone |
| D-007 | 2026-12-06 | History includes trends and a printable doctor report (Phase 3) | Past-days list; today only | Entries must be stored in a chart- and report-friendly shape from day one |
| D-008 | 2026-12-06 | Host everything on Cloudflare free tier: Workers, D1, Durable Objects, Cron | Supabase + Vercel | $0 target; single provider; SQLite data model |
| D-009 | 2026-12-06 | Any member can edit the schedule; every change is logged | Admins only | Low friction; audit trail on schedule edits is mandatory |
| D-010 | 2026-12-06 | Schedules stored in Dad's time zone; viewers see their own time alongside | Single time zone | All time maths goes through one tested conversion layer |
| D-011 | 2026-12-06 | English only | English + one more | No i18n layer in v1 |
| D-012 | 2026-12-06 | PIN hash uses PBKDF2-SHA256 at 10k iterations, not 100k | 100k (plan §8); bcrypt/scrypt (not in WebCrypto) | 100k measured ~26 ms CPU against the free plan's 10 ms per request; 10k is ~3 ms. Offline brute force of a 6-digit PIN is feasible either way if the database leaks, so rotation of PIN + link stays the remedy |
| D-013 | 2026-12-06 | Owner's standing instruction: "keep building till we have the final app". Specs 003–010 are shaped from the constitution and earlier answers, approved under that instruction, and features are committed only when the owner says so | Stop at every gate | Faster; the owner reviews on GitHub and in the specs; questions only where a choice cannot be defaulted |
| D-014 | 2026-12-06 | A dose is due at its time and overdue 30 minutes later (default; owner did not pick) | 15 min; 1 hour | Overdue drives the red band and the family-wide alert in 005 |
| D-015 | 2026-12-06 | Dose actions: Given and Skip (with optional reason) close the dose; Snooze pauses alerts for that dose for everyone for 10 min; End stops the alarm on the member's own phone only, the dose stays open (USER: "skip button too, snooze and end button like alarm") | End closes the dose for everyone | A missed insulin cannot be silenced for the whole family by one tap |
| D-016 | 2026-12-06 | BP entry is systolic / diastolic (mmHg) plus optional pulse; urine care day runs midnight to midnight in Dad's zone (defaults) | Top/bottom only; 6 am or 7 am day start | Same care day as the checklist |
| D-017 | 2026-12-06 | Live sync: one Durable Object per circle broadcasts "changed" over hibernating WebSockets; phones refetch. Polling only as a fallback when the socket is down | Poll every 3 s | Keeps the free-plan request budget; meets the 3 s Phase 1 exit |
| D-018 | 2026-12-06 | Past days can be corrected for 30 days (today and the 30 days before); older days are view only. Corrections never delete: undo and remove keep who and when, and late entries are marked "added later" (default; owner did not pick) | 7 days; no limit | Long enough to fix last month before a doctor visit; old records stay trustworthy |
