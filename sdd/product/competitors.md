# Competitor scan — what to learn, December 2026

Researched 2026-12-13 from official sites, App Store listings, help centres and review aggregators
(Google Play pages and store screenshots could not be read; anything marked unverified was a
third-party claim). Apps: Caring Village, CareClinic, CircleCare, Medisafe, Dosecast,
MyTherapy, Apple Health Medications, mySugr, InPen / MiniMed Go.

## 1. Is seniorApp still worth having?

Yes, for this family. No app found combines all of: **any member marks a dose** (not view-only),
**family alerts that escalate on an overdue dose**, **alerts that reach phones outside the app**
(Telegram), **an audit trail that never erases**, **no accounts, no app store, no paywall**, and
**times kept in Dad's zone with each viewer's own time beside it**.

| App | Family can mark doses? | Family alerted on a miss? | Main gap for us |
|---|---|---|---|
| CircleCare | Yes (roles) | Yes: 15 m person, 30 m caregivers, 1 h everyone | Push in its own app only (web app sends none); free tier 1 member, $6.99/mo; very new |
| CareClinic | Yes (per-person check-in / edit / delete switches) | A "nudge" (timing unclear) | Heavy paywall, accidental subscriptions, data-loss complaints |
| Caring Village | Yes (aides check off meds) | "Missed-dose reminders" (unclear) | No BP or glucose; ads; time-zone duplicate bug fixed Jan 2026 |
| Medisafe | **No** (Medfriend is view-only) | After a fixed 1 h; admits false alarms | Locked after 14-day trial (reported, Jan 2026) |
| MyTherapy | No caregiver accounts | No | One person's own tracker |
| Dosecast | No | No | Consumer app appears abandoned (US App Store page gone) |
| Apple Health | No | No evidence of family miss alerts; one follow-up to the patient at 30 m | iPhone only |
| mySugr / InPen | No (report sharing) | No (patient only) | Diabetes depth, not a care circle |

The closest rival is **CircleCare**. Watch it; borrow from it.

## 2. Ranked lessons to apply

Effort: S = a day or less, M = a few days. "Decision" means it reverses or narrows a recorded
decision and needs the owner's yes first.

| # | Lesson | Seen in | Why it matters for Dad | Effort | Notes |
|---|---|---|---|---|---|
| 1 | **Evening daily summary** to the Telegram group at a fixed hour in Dad's zone ("Today: 5 of 6 given, 1 skipped (refused), BP 132/84, urine 1,450 mL"), with no health details in the push text | CircleCare | Family abroad gets one calm update instead of opening the app; catches a quiet bad day | M | New 005/006 FR; reuses the sweep |
| 2 | **As-needed (PRN) medicines** with "Last given 2:10 PM by Ayesha" on the row, and a "check first" if given again within a set gap | CircleCare, Apple, MyTherapy | Paracetamol, laxatives: the commonest double-dose risk with several carers | M | 002 lists as-needed as out of scope: Decision |
| 3 | **Weekday / every-other-day schedules** and an end date ("for 7 days") | CircleCare, Dosecast, Apple | Antibiotic courses, weekly injections, alternate-day pills | M | 002 out of scope: Decision |
| 4 | **Blood sugar as a first-class reading** with a meal tag (before breakfast, after meal, bedtime) and per-tag averages in Trends and the report | mySugr, Apple, MyTherapy | The doctor reads sugar by meal; today it is an "Other" item | M | Narrows mission non-goal: Decision |
| 5 | **Insulin units** (optional, defaulting to the schedule's dose text) on the Given record; never a dose calculator | MyTherapy, InPen | Report shows doses actually given; calculators are regulated devices | S–M | Roadmap "Not now" says revive when the doctor asks: Decision |
| 6 | **Fix-the-time shortcut** on Given: Now / On time / Pick a time | Medisafe | Caretaker logging after the fact is the normal case | S | We have Change time; this makes it one step |
| 7 | **Mark a whole time slot given** ("Give all 8:00 AM") with a confirm listing each item | Apple, Medisafe | Morning pills are 3–5 items at once | S | Keep per-item undo |
| 8 | **Refill count** and "running low" alert | CareClinic, Medisafe, Dosecast, MyTherapy | Running out on a weekend is a real miss | M | New feature |
| 9 | **Step-by-step escalation** (one named person first, then everyone) | CircleCare, Medisafe | Only if whole-family alerts start to feel noisy | M | Roadmap "on-duty rota": revive when alerts feel noisy |
| 10 | **Daily midnight regression test** from a phone in another zone | MyTherapy bug, Caring Village bug | Both shipped day/time-zone bugs; ours is a stated risk | S | Test only |

## 3. Things to avoid

- **View-only family** (Medisafe, Apple): the whole point is that the person with Dad marks it.
- **Paywalls and accidental subscriptions** (Medisafe, CareClinic, mySugr PRO): keep it free.
- **A reminder that moves but the dose on screen does not** (Medisafe "Reschedule"): the dose shown and its alert must always match (D-029 already holds this).
- **Gamification** (mySugr's monster, streaks): it motivates a patient, not a paid carer.
- **Dose calculators, active insulin, A1c estimates**: regulated medical devices; keep "record, don't advise".
- **Automatic imports that duplicate entries** (InPen carb import): we have none; keep it that way.
- **Losing the schedule on restore** (Apple archive): our versions keep every schedule.

## 4. Already ahead (keep these obvious in the UI and Help)

- Family alerted 30 minutes after an overdue dose, repeating, and End silences only your own phone.
- Any member marks; every action is attributed and kept.
- Readings by hand in large type; status in words, not colour alone (CareClinic is the only other app that says so).
- Doctor report and full export, free.
