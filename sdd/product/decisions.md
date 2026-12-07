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
