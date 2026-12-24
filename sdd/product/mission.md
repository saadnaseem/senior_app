# Mission — the WHY

Status: DRAFT (awaiting approval) · Last updated: 2026-12-06

## 1. One-line pitch

A shared, live daily care checklist for one senior, so the whole family and the caretaker can
see at a glance whether insulin, medicines, blood pressure and urine output were handled today,
and step in when something was missed.

## 2. Problem

Dad needs insulin, medicines, blood-pressure checks and urine-output measurement every day.
Several people share that care (caretaker, Mom, siblings), some far away. Today nobody can tell
whether a dose was already given without asking, so doses risk being missed or doubled, and the
readings are scattered and not available at doctor visits.

## 3. Target users

| Persona | Context | Cares about |
|---|---|---|
| **Caretaker** | On site, does most care tasks, not technical, on a phone | One-tap logging, clear "what's due now" |
| **Family on site** (e.g. Mom) | Backup when something is missed | Being alerted quickly, knowing exactly what is outstanding |
| **Remote family** (siblings) | Other time zones, phone | Reassurance, trends, being able to nudge someone |
| **Dad (care recipient)** | Does not use the app's screens; may log by talking to his own AI assistant (D-036, amends D-003) | Getting care on time; saying "I took my pills" once, in his own words; may look at a read-only view |

## 4. Jobs to be done (ranked)

1. Know right now whether each scheduled item today is done, due, or overdue, and who did it.
2. Mark an item done in one or two taps, so the rest of the family sees it within seconds.
3. Be reminded when something is due, and have the whole family alerted if it stays undone.
4. Record blood pressure readings and each urine volume, with an automatic daily urine total.
5. See trends over days/weeks and hand the doctor a printable summary.

## 5. Differentiators

- Built for **one person cared for by many**, not a personal pill reminder.
- No accounts, emails or passwords: invite link + name + family PIN.
- Alerts go where the family already is (a Telegram group) plus phone push.
- Deliberately worse at: multi-patient management, clinical depth, device integration.

## 6. Success metrics

| Metric | Target | Horizon |
|---|---|---|
| Scheduled insulin doses marked given within the grace period | ≥ 95% | first 30 days of use |
| Overdue item acknowledged (marked done or skipped with reason) after escalation | ≤ 30 min median | first 30 days |
| Days with a complete urine total and ≥ 1 BP reading | ≥ 90% | first 30 days |
| Members who logged or viewed in a week | ≥ 3 | by week 2 |
| Time to mark a due item done from opening the app | ≤ 10 seconds | at launch |

## 7. Product principles

1. **Never lose or hide a care event.** Entries are corrected with history, not silently erased.
2. **One glance, one tap.** The Today screen answers "is everything done?" without scrolling far.
3. **Record, don't advise.** The app logs and reminds; it never suggests doses or interprets readings.
4. **Every entry has a name and a time.** Who did what, when, is always visible.
5. **Dad's local time is the truth.** Schedules live in his time zone; viewers see their own alongside.
6. **Reliability over features.** A reminder that fails to fire is the worst bug this product can have.
7. **Large, legible, forgiving.** Big targets, high contrast, undo instead of confirm dialogs.

## 8. Constraints

- Budget: $0/month target on free tiers.
- Team: one developer (the owner) plus Claude.
- Platform: phone browsers (iOS Safari, Android Chrome); installable to the home screen.
- English only.
- Health data of a family member: private by default, not indexed, no third-party analytics.
- No deadline given. [ASSUMED: "as soon as it's solid"]

## 9. Non-goals

- Not a medical device; no dosing calculation, no clinical alerts on reading values in v1 (the family may set its own BP alert limit, D-026).
- Not multi-patient / multi-family SaaS. One care circle per deployment in v1.
- No native iOS/Android app, no app-store distribution.
- No integration with glucose meters, BP cuffs, pharmacies or health records.
- No per-user email/password accounts or social login.
- No blood-glucose or insulin-unit tracking in v1 (insulin is given / not given only).
- No fluid-intake tracking in v1.

## 10. Glossary

| Term | Meaning |
|---|---|
| **Care circle** | Dad's shared space: his schedule, entries and members. |
| **Member** | A person who joined the circle via the invite link (caretaker or family). |
| **Care item** | Something on the schedule: an insulin dose, a medicine, a BP check, etc. |
| **Occurrence** | One scheduled instance of a care item on a given day and time. |
| **Entry** | A record made by a member: occurrence marked given/skipped, a BP reading, a urine volume. |
| **Due / Overdue** | Due = scheduled time reached. Overdue = grace period passed with no entry. |
| **Grace period** | Minutes after the due time before escalation (default 30). |
| **Escalation** | Alerting the whole circle that an item is overdue. |
| **Care day** | The 24-hour day in Dad's time zone used for daily totals. |

## Assumptions

- [ASSUMED: one family PIN shared by all members, changeable by an admin]
- [ASSUMED: the care day runs midnight to midnight in Dad's time zone; start hour configurable later]
- [ASSUMED: the owner (you) is the first admin and the only one who can rotate the invite link/PIN]
