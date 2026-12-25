# Lines on screen

> IMP-355. Made 2026-12-24 from branch `rel-polish`. Nothing here has been removed from the app.

Every explanatory sentence, hint, helper text, caption and empty-state line the app shows, by screen.
Left out: field labels, buttons, headings, error messages, "Saved" confirmations, and the data itself
(names, times, readings, totals, who did it and when).

**How to answer:** write Keep or Remove in the last column, or just say "remove L3, L7".
Words in {braces} change (a name, a time). "/" separates lines of which one shows at a time. Line
numbers are from this branch and will move as the files change; the words are what to search for.

**Help** (`src/web/screens/Help.tsx`) is all explanation, so its lines are not listed. Say if it
should be cut down too.


## Today

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L1 | Marking these records them on yesterday's chart. | Under "Still open from yesterday", while a dose from last night is still open | `src/web/screens/Today.tsx:475, 493` | |
| L2 | Reminders may not be working. Check the doses yourself. | Amber warning, when the server says its reminder run is late | `src/web/screens/Today.tsx:434` | |
| L3 | Alerts are off on this phone. | Amber warning with a "Turn on alerts" button, while this phone has alerts off | `src/web/screens/Today.tsx:522` | |
| L4 | Add {Dad}'s insulin, medicines and blood pressure checks, and they will show here each day. | Empty schedule, under "Nothing on the schedule yet" | `src/web/screens/Today.tsx:543` | |
| L5 | Tap **Given** when {Dad} has had a dose, or **Skip** and say why. | "How this works" card, until Got it is tapped | `src/web/screens/Today.tsx:660` | |
| L6 | Tapped the wrong one? **Undo** opens it again. | Same card | `src/web/screens/Today.tsx:664` | |
| L7 | Everyone in the family sees the change at once, with your name. | Same card | `src/web/screens/Today.tsx:667` | |
| L8 | Next: {item} at {time} | Second line of the status band (green or neutral band), when a dose is still to come | `src/shared/today.ts:188` | |

## Today and History day: dose rows

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L9 | you {time} / day before / next day | Under a dose's time, when this phone is in another time zone | `src/web/components/dose/DoseRow.tsx:146` | |
| L10 | Added later | On a History day, beside a dose marked after that day | `src/web/components/dose/DoseRow.tsx:179` | |
| L11 | Time changed to {time} from today. This dose counts for {time} today. (or "Now {name}, at {time} from today. …") | Under a marked dose whose time was changed "starting now" | `src/web/components/dose/DoseRow.tsx:184` | |
| L12 | Moved from {time}. | Under a dose that was moved here today while still open | `src/web/components/dose/DoseRow.tsx:195` | |
| L13 | Alarm off on this phone | Under a ringing dose after End alarm on this phone | `src/web/components/dose/DoseRow.tsx:205` | |
| L14 | Marked, then undone at {time}. Check before giving. | Amber note on an open dose that was marked and undone | `src/web/components/dose/DoseRow.tsx:228` | |
| L15 | Already given today at {time} by {name} (the {time} dose, before its time changed). | Amber note on an open dose whose item was already given today at its old time | `src/web/components/dose/DoseRow.tsx:241` | |

## Dose sheets (Given early or late, Give all, Undo, Skip, Change time)

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L16 | {Name} gave it at {time}, as the {time} dose, before its time changed. Mark it given again only if {Dad} has really had a second dose. | Given sheet, when the item was already given today at its old time | `src/web/components/dose/sheets.tsx:89` | |
| L17 | You marked it given at {time} and undid it at {time}. Give it only if it was not given then. | Given sheet, for a dose you marked and undid yourself | `src/web/components/dose/sheets.tsx:99` | |
| L18 | {Name} marked it given at {time}, and {name} undid it at {time}. Check with them that it was not given before you give it. | Given sheet, for a dose someone else marked or undid | `src/web/components/dose/sheets.tsx:104` | |
| L19 | It is also not due for {duration}. | Given sheet, an undone or already-given dose that is also early | `src/web/components/dose/sheets.tsx:115` | |
| L20 | It was due {duration} ago; if it was given earlier, pick the time. | Given sheet, an undone or already-given dose that is also late | `src/web/components/dose/sheets.tsx:116` | |
| L21 | Check this is the right dose before you mark it given now. | Given sheet, a dose marked well before its time | `src/web/components/dose/sheets.tsx:120` | |
| L22 | Check this is the right check before you record it now. | Reading sheet for a BP check or number well before its time | `src/web/components/dose/sheets.tsx:119` | |
| L23 | If it was given earlier, pick the time it was given so the chart is right. | Given sheet, a dose marked 15 minutes or more late | `src/web/components/dose/sheets.tsx:121` | |
| L24 | {Item} is a high-alert medicine. / Last given by {name} at {time} today. (or "Not given today or yesterday.") / Dose: {dose} | Amber box in the Given sheet, a high-alert item marked early | `src/web/components/dose/sheets.tsx:126` | |
| L25 | Each one is marked given now, with its own Undo. | Give all sheet | `src/web/components/dose/sheets.tsx:188` | |
| L26 | Mark these one by one | Give all sheet, above the items it does not mark (insulin, readings) | `src/web/components/dose/sheets.tsx:200` | |
| L27 | {Name} marked {item time} given at {time}. Undoing opens it again for everyone, and its alerts start again if it is late. Its reading is removed too. | Undo sheet (someone else's entry, or one older than 5 minutes); last sentence only with a reading | `src/web/components/dose/sheets.tsx:256` | |
| L28 | It will show as not given, with your name and the reason. | Skip sheet | `src/web/components/dose/sheets.tsx:303` | |
| L29 | Pick or type a reason to skip. | Skip sheet, until a reason is there | `src/web/components/dose/sheets.tsx:325` | |
| L30 | {Dad}'s time, today, {date}. | Change-time sheet, above the time | `src/web/components/dose/sheets.tsx:383` | |
| L31 | This is after midnight, the day after the dose. / This is the evening before the dose. | Change-time sheet, when the picked time falls on another day | `src/web/components/dose/sheets.tsx:388` | |

## As-needed medicines (Today)

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L32 | Not given in the last 24 hours | As-needed card with no dose in the last day | `src/web/screens/AsNeeded.tsx:66` | |
| L33 | {n} today · at most {n} · today's limit is reached | As-needed card, under the last dose | `src/web/screens/AsNeeded.tsx:68` | |
| L34 | At least {n} hours apart · at most {n} a day. | In the amber box of the "Check before giving again" sheet, and under the title of the Give sheet | `src/web/screens/AsNeeded.tsx:185, 220` | |
| L35 | Check with the family before you give another. | "Check before giving again" sheet | `src/web/screens/AsNeeded.tsx:187` | |
| L36 | {Dad}'s time, today. | Give sheet, under "Given at" when picking a time | `src/web/screens/AsNeeded.tsx:226` | |

## Readings sheets (blood pressure, urine, other readings)

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L37 | Pick {Dad}'s day. / Today, {date} ({Dad}'s day) / {date} ({Dad}'s day) | Under the day field of a reading sheet | `src/web/screens/Readings.tsx:126` | |
| L38 | mmHg | Under "Systolic (top)" and "Diastolic (bottom)" | `src/web/screens/Readings.tsx:311, 320` | |
| L39 | Like "left arm" or "after a walk". | Under the BP note field | `src/web/screens/Readings.tsx:336` | |
| L40 | **Check the numbers: {reading}.** They are far from most readings. Save them if that is what the meter showed; otherwise change them above. | BP sheet, after Save with unusual numbers | `src/web/screens/Readings.tsx:341` | |
| L41 | **This is at or above the family's alert limit ({limit}).** Saving it tells everyone with alerts on. (or "It was taken earlier, so no alert is sent.") | BP sheet, amber, a reading at or above the limit | `src/web/screens/Readings.tsx:348` | |
| L42 | Tap an amount to save it, or type it. To add a note, type the note first. | Urine sheet, above the quick amounts | `src/web/screens/Readings.tsx:453` | |
| L43 | Like "in the night". | Under the urine note field | `src/web/screens/Readings.tsx:478` | |
| L44 | **Check the number: {amount}.** That's more than usual for one entry. Save it if that is what you measured; otherwise change it above. | Urine sheet, after Save with a large amount | `src/web/screens/Readings.tsx:480` | |
| L45 | {Item} was in {unit} on {date}. Check the number, then save. (or "{Item} had no number on {date}. Save it as done, or pick another day.") | Other-reading sheet, amber, when the item's unit was different on the picked day | `src/web/screens/Readings.tsx:609` | |
| L46 | Save it only if it really was given then. | As-needed entry on a past time, amber, under the limit check | `src/web/screens/Readings.tsx:635` | |
| L47 | It comes off the chart and out of the totals. History keeps it, with your name as the person who removed it. | Remove-a-reading sheet | `src/web/screens/Readings.tsx:883` | |
| L48 | Nothing logged yet. | Urine and other-reading sections with no entry (a History day; Today leaves empty sections out) | `src/web/screens/Readings.tsx:940, 1021` | |
| L49 | from {n} entries | Beside the urine total | `src/web/screens/Readings.tsx:946` | |
| L50 | No readings yet. | Blood pressure section with no entry | `src/web/screens/Readings.tsx:984` | |

## History

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L51 | Tap a day to see or fix it. | Under the heading | `src/web/screens/History.tsx:61` | |
| L52 | You can add or fix entries on today and the 30 days before. | Above "Go to a day" | `src/web/screens/History.tsx:84` | |

## History day

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L53 | {Dad} | Under the date heading | `src/web/screens/Day.tsx:105` | |
| L54 | Days more than 30 days ago are view only. | Info box on a day that can no longer be changed | `src/web/screens/Day.tsx:138` | |
| L55 | Nothing was on the schedule this day. | A day with no doses | `src/web/screens/Day.tsx:141` | |
| L56 | Nothing was recorded. | Under "Log", a day with no entries | `src/web/screens/Day.tsx:233` | |
| L57 | Added later | In the log, beside an entry made after that day | `src/web/screens/Day.tsx:244` | |
| L58 | This address has a date that isn't on the calendar, so there's no day to show. | A day address with a bad date | `src/web/screens/Day.tsx:44` | |

## All activity

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L59 | Everything recorded for {Dad}, newest first, with who did it and when. | Under the heading | `src/web/screens/Activity.tsx:101` | |
| L60 | Nothing has been recorded yet. | No entries at all | `src/web/screens/Activity.tsx:116` | |
| L61 | Nothing matches these filters. | No entries for the chosen filters | `src/web/screens/Activity.tsx:120` | |
| L62 | A medicine, a person, or words from a note. | Under the Search field | `src/web/screens/Activity.tsx:196` | |
| L63 | Added later | Beside an entry made after its day | `src/web/screens/Activity.tsx:294` | |

## Trends

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L64 | {Dad}'s numbers over time. They are shown as recorded. | Under the heading | `src/web/screens/Trends.tsx:52` | |
| L65 | The chart started on {date}. | When the range reaches before the chart's first day | `src/web/screens/Trends.tsx:74` | |
| L66 | Each mark runs from the bottom number to the top number. | Blood pressure chart | `src/web/screens/Trends.tsx:143` | |
| L67 | Tap the chart to read a value. | Above every chart, until a value is picked | `src/web/components/Chart.tsx:174` | |
| L68 | No readings in this range. / No doses were due in this range. | A chart section with nothing to draw | `src/web/screens/Trends.tsx:132, 204` | |

## Report (doctor report)

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L69 | {Dad}'s chart started on {date}, so this report covers {n} days, not {n} days. | Info box, when the range reaches before the chart's first day | `src/web/screens/Report.tsx:112` | |
| L70 | Times are {Dad}'s local time, {zone}. Made {date}, {time} by {name}, from the family's care chart. | Top of the report (also on paper) | `src/web/screens/Report.tsx:284` | |
| L71 | No doses were due in this range. / None. / Nothing on the schedule. / No readings in this range. / No urine entries in this range. | A report part with nothing in it | `src/web/screens/Report.tsx:294, 327, 350, 370, 394, 434, 461` | |

## Schedule

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L72 | {Dad}'s daily care. Every item repeats each day. (or, in another time zone: "{Dad}'s daily care, in {Dad}'s time. Your time is shown under each.") | Under the heading | `src/web/screens/Schedule.tsx:84` | |
| L73 | Add {Dad}'s insulin, medicines, blood pressure checks and anything else to track. | Empty schedule card | `src/web/screens/Schedule.tsx:99` | |
| L74 | you {time} / day before / next day | Under an item's time, when this phone is in another time zone | `src/web/screens/Schedule.tsx:187` | |
| L75 | {dose} · in {unit} · {limits} · usually {name} · changes start tomorrow (or "new times start tomorrow") | Detail line under an item's name; each part only when set | `src/web/screens/Schedule.tsx:154–163, 208` | |

## Schedule changes

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L76 | The latest 50 changes to the schedule, newest first. | Under the heading | `src/web/screens/Changes.tsx:33` | |
| L77 | No changes yet. | No changes | `src/web/screens/Changes.tsx:36` | |
| L78 | Doses and readings are in All activity. | Bottom of the screen | `src/web/screens/Changes.tsx:56` | |

## Add / Edit an item

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L79 | Times are in {Dad}'s time zone ({zone}). It repeats every day. | Under the heading (second sentence not for as-needed) | `src/web/screens/ItemForm.tsx:376` | |
| L80 | For anything else to note on any day. It never sends alerts; change or stop it on the Schedule. | Under the heading of "Add a reading" | `src/web/screens/ItemForm.tsx:375` | |
| L81 | · to change the type, stop this item and add a new one. | Edit, beside the item's type | `src/web/screens/ItemForm.tsx:424` | |
| L82 | As written on the pen, for example "Lantus". / For example "Temperature" or "Oxygen". / For example "Paracetamol". / For example "Morning pills" or "Night tablets". / For example "Morning walk" or "Physio exercises". / What is it? For example "Blood sugar", "Weight" or "Walk". | Under the Name field; one of these, by type | `src/web/screens/ItemForm.tsx:479–492` | |
| L83 | Which insulin is it? Add the name on the pen, so two insulins are not mixed up. | Info box, an insulin with no name of its own | `src/web/screens/ItemForm.tsx:503` | |
| L84 | There is already an item called {name}. You can still save it. | Info box, a name already on the schedule | `src/web/screens/ItemForm.tsx:507` | |
| L85 | Like "mg/dL", "kg" or "glasses". Leave it empty if there is nothing to count: it is then just "Done". (Exercise: Like "minutes" or "steps". …) | Under "Unit (optional)" (Other, Exercise, a reading) | `src/web/screens/ItemForm.tsx:529–530` | |
| L86 | Numbers outside these are refused, to catch typing mistakes. The app never judges a number. | Under Lowest / Highest, when a unit is set | `src/web/screens/ItemForm.tsx:558` | |
| L87 | No reminders. Today shows when it was last given and by whom, and asks first if it is given again too soon. | Medicine, "As needed" chosen | `src/web/screens/ItemForm.tsx:582` | |
| L88 | How much each time, like "500 mg". / What is in this set, like "Metformin 500 mg, Amlodipine 5 mg". / How many units, like "10 units". Only a reminder; the app records given or not given. / Like "10 units". Only a reminder; the app records given or not given. | Under "Dose (optional)"; one of these, by type | `src/web/screens/ItemForm.tsx:627–635` | |
| L89 | Like "Mom" or "the caretaker". Everyone still gets reminders. | Under "Usually done by (optional)" (second sentence only when the item reminds) | `src/web/screens/ItemForm.tsx:648` | |
| L90 | This item already has a change starting tomorrow. What you save now starts with it; today stays as it is. | Info box, editing an item with a change waiting | `src/web/screens/ItemForm.tsx:658` | |
| L91 | For insulin and others where a second dose by mistake can do harm. Given early, it asks first and says who gave the last one. It is never part of Give all. | Under the "High-alert medicine" tick | `src/web/screens/ItemForm.tsx:729` | |
| L92 | No times: it never beeps. Log it any time from Today. / It reminds at these times, like a medicine. | Under "Times" of an Other item | `src/web/screens/ItemForm.tsx:790–791` | |
| L93 | {Times} has already passed today. Choose below whether it counts today or starts tomorrow. / Today's {times} dose will show on Today as overdue, so it can be given or skipped. Alerts for it start as soon as you save. / {Times} has already passed today, so it starts tomorrow. (+ "{Times} is still today.") | Info box, adding an item with a time that already passed today; one of the three, by the choice below | `src/web/screens/ItemForm.tsx:854–875` | |
| L94 | It comes off the schedule from now on. Past records keep it. | Stop sheet | `src/web/screens/ItemForm.tsx:921` | |
| L95 | Today's doses could not be checked. Look at Today before giving any {item} dose. | Stop sheet, when today's doses could not be read | `src/web/screens/ItemForm.tsx:931` | |
| L96 | (what stopping does to today's doses, in one message) | Stop sheet; the words come from `stopTodayText` in src/shared/schedule.ts | `src/web/screens/ItemForm.tsx:936` | |
| L97 | It changes what is left of {item} today. Still to come today now: {times}. After the change: {times}. | "Start now or tomorrow?" warning, when an edit changes today's doses | `src/web/screens/ItemForm.tsx:1036` | |
| L98 | Today's {time} dose was already given, so with Start now it counts for {time}. There is no second dose today. | Same warning, a marked dose whose time moves | `src/web/screens/ItemForm.tsx:1042` | |
| L99 | Today's {time} dose is not marked yet. With Start now it moves to {time}: one dose, not two. | Same warning, an open dose whose time moves | `src/web/screens/ItemForm.tsx:1049` | |
| L100 | Today's {times} dose is already marked, so starting now could add another dose today. | Same warning | `src/web/screens/ItemForm.tsx:1055` | |
| L101 | Today's list changes right away: {times}. | Under "Start now" | `src/web/screens/ItemForm.tsx:1008` | |
| L102 | Today stays as it is: {times}. | Under "Start tomorrow" | `src/web/screens/ItemForm.tsx:1025` | |

## Family

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L103 | {n} people can see and log {Dad}'s care. | Under the heading | `src/web/screens/Family.tsx:84` | |
| L104 | Is this you on a new phone? | On a waiting sign-in request under your own name (admins) | `src/web/screens/Family.tsx:133` | |
| L105 | You · active now / Active 5 min ago … | Under each member's name | `src/web/screens/Family.tsx:184` | |
| L106 | Everyone here can see {Dad}'s chart, mark doses given or skipped, add readings, change the schedule and share the invite link. | "Who can do what" section | `src/web/screens/Family.tsx:224` | |
| L107 | **Admins** can also make or remove admins, remove people, change the PIN and make a new invite link. | Same section | `src/web/screens/Family.tsx:228` | |
| L108 | You are an admin. / You are a member. | Same section | `src/web/screens/Family.tsx:232` | |
| L109 | This phone stops getting {Dad}'s alerts. To come back you will need the invite link and the family PIN. | Sign-out sheet | `src/web/screens/Family.tsx:260` | |
| L110 | A Speak button on Today: say a reading, check it, save it. The recording is sent to {company} to be turned into text. This app does not keep it. | "Speak to log" setting | `src/web/screens/Family.tsx:355` | |
| L111 | {Dad} can talk with a voice AI. | Companion setting | `src/web/screens/Family.tsx:413` | |
| L112 | Only do this if {name} told you it is their phone. (or "Only do this if it is your own new phone and you have it with you.") Everything logged on it will show {name}'s name. | "Let this phone in" sheet | `src/web/screens/Family.tsx:513` | |
| L113 | You will no longer see {Dad}'s chart or get alerts, and every phone you use is signed out. Your name stays on what you logged. To come back you will need the invite link and the family PIN. | Leave sheet | `src/web/screens/Family.tsx:661` | |
| L114 | You are the only admin, so you can't leave yet. Make someone else an admin first (Manage, then Make admin), then you can leave. | Leave sheet, for the only admin | `src/web/screens/Family.tsx:655` | |
| L115 | Their phones will be signed out at once. Their name stays on what they logged. | Remove-member sheet | `src/web/screens/Family.tsx:758` | |
| L116 | Without a new PIN they could join again with the old link. | Remove-member sheet, under "Also change the PIN" | `src/web/screens/Family.tsx:776` | |
| L117 | A new PIN signs out everyone else and your other phones. They get no alerts until they open the invite link and enter the new PIN. This phone stays signed in. | Remove-member sheet with "Also change the PIN" ticked; also Invite, Change PIN (see Invite) | `src/web/screens/Family.tsx:781 (words in src/web/pin.ts:6)` | |
| L118 | Admins can remove people, change the PIN and make a new link. | Manage-member sheet, under Make admin | `src/web/screens/Family.tsx:813` | |

## Settings (Family → This phone)

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L119 | These change only this phone, not anyone else's. | Under "This phone" | `src/web/screens/Family.tsx:554` | |
| L120 | Automatic follows the phone's own setting. | Under "Light or dark" | `src/web/screens/Family.tsx:569` | |
| L121 | It changes on everything you have logged, too. | Change-name sheet, under the name field | `src/web/screens/Family.tsx:620` | |
| L122 | You can sign in with it on a new phone. / Link one to get back in on a new phone without the PIN. | Google account, linked / not linked (only where Google sign-in is on) | `src/web/screens/Google.tsx:42, 49` | |

## Alerts

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L123 | Who gets told when {Dad}'s doses are due or late. | Under the heading | `src/web/screens/Alerts.tsx:76` | |
| L124 | **Nobody will be alerted when a dose is late.** Turn on alerts on at least one phone below, or ask an admin to connect the family Telegram group. | Amber warning, when no phone and no group would be alerted | `src/web/screens/Alerts.tsx:395` | |
| L125 | Alerts about {Dad}'s doses go to {who}. | Coverage line at the top | `src/web/screens/Alerts.tsx:416` | |
| L126 | Anyone not listed gets no alerts on their phone, only in the Telegram group. | Under the list of who is alerted | `src/web/screens/Alerts.tsx:365` | |
| L127 | On a phone that is not receiving alerts, open this page, turn alerts off, then on again. | Under that list, when a phone is not receiving | `src/web/screens/Alerts.tsx:361` | |
| L128 | Alerts are off on this phone. / Alerts are on for this phone. | "This phone" section | `src/web/screens/Alerts.tsx:487, 497` | |
| L129 | On iPhone, alerts work only from the Home Screen app. 1. Tap the Share button in Safari. 2. Tap Add to Home Screen. 3. Open seniorApp from your Home Screen and come back here. | "This phone", iPhone in Safari | `src/web/screens/Alerts.tsx:461–465` | |
| L130 | This browser cannot show alerts. Try Chrome on Android, or Safari on iPhone from the Home Screen. | "This phone", a browser without alerts | `src/web/screens/Alerts.tsx:471` | |
| L131 | Alerts are blocked for this app in the phone's settings. Allow notifications for seniorApp there, then come back. | "This phone", notifications blocked | `src/web/screens/Alerts.tsx:478` | |
| L132 | Phone alerts are not set up for this app yet. Whoever installed it needs to add the alert keys. | "This phone", the app has no alert keys | `src/web/screens/Alerts.tsx:452` | |
| L133 | Alerts go to **{group}**. | Telegram section, connected | `src/web/screens/Alerts.tsx:154` | |
| L134 | Telegram alerts are not set up for this app yet. / An admin can connect the family Telegram group. | Telegram section, no bot / not an admin | `src/web/screens/Alerts.tsx:150, 214` | |
| L135 | 1. Add the care chart bot to your family group in Telegram. 2. Send any message in that group. 3. Come back here and tap Find my group. | Telegram section, admin, not connected | `src/web/screens/Alerts.tsx:218–222` | |
| L136 | No group found yet. Check the bot is in the group, send a message there, then try again. | After Find my group finds none | `src/web/screens/Alerts.tsx:240` | |
| L137 | The family's Telegram group will get no more alerts and no evening summary. Phones with alerts on still get theirs. You can connect it again here. | Disconnect-Telegram confirmation | `src/web/screens/Alerts.tsx:182` | |
| L138 | Every day at {hour} ({Dad}'s time), one message to the group: doses given, skipped and not marked, and the day's readings. (or "Off.") | Evening summary section | `src/web/screens/Alerts.tsx:541` | |
| L139 | An admin can change this. | Evening summary and BP limit, for a member | `src/web/screens/Alerts.tsx:546, 613` | |
| L140 | When {Dad}'s blood pressure is recorded at {limit} or higher, everyone with alerts on is told: the reading, who recorded it and when. (or "Off. The family can choose a limit; a reading at or above it is then sent to everyone with alerts on.") | Blood pressure limit section | `src/web/screens/Alerts.tsx:608` | |
| L141 | When one of {Dad}'s doses is late, this phone can ring so someone sees it. | "Get alerts on this phone?" screen after joining, under the heading | `src/web/screens/Alerts.tsx:689` | |
| L142 | On an iPhone, first add this app to the Home Screen (Share, then Add to Home Screen). Open it from there and turn alerts on in Family, then Alerts. | Same screen, iPhone in Safari | `src/web/screens/Alerts.tsx:706` | |
| L143 | You can change this any time in Family, then Alerts. | Same screen, bottom | `src/web/screens/Alerts.tsx:739` | |

## Invite

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L144 | Send this link, then tell them the PIN yourself. The PIN is not in the link. | Under the heading | `src/web/screens/Invite.tsx:33` | |
| L145 | A new PIN signs out everyone else and your other phones. They get no alerts until they open the invite link and enter the new PIN. This phone stays signed in. AI assistants are disconnected. | Change PIN form (last sentence only with assistants on) | `src/web/screens/Invite.tsx:146 (words in src/web/pin.ts:6)` | |
| L146 | Make a new link? The old link stops working at once. | After "Make a new link", before confirming | `src/web/screens/Invite.tsx:166` | |
| L147 | A new link stops the old one working. Nobody already signed in is affected. | Under the admin buttons | `src/web/screens/Invite.tsx:191` | |

## Join

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L148 | Care circle for | Above the name on the PIN screen | `src/web/screens/Join.tsx:216` | |
| L149 | Don't know the PIN? Ask whoever sent you this link. | Under the PIN form | `src/web/screens/Join.tsx:255` | |
| L150 | Tap your name. Your name is shown on everything you log. | "Who are you?", under the heading | `src/web/screens/Join.tsx:328` | |
| L151 | On this phone | Under a name this phone has used before | `src/web/screens/Join.tsx:341` | |
| L152 | {Name}'s name hasn't been used on this phone before. | "Is this {name}'s phone?", under the heading | `src/web/screens/Join.tsx:465` | |
| L153 | So that everything logged shows who really did it, an admin needs to let this phone in as {name}. It takes them one tap. | Same screen | `src/web/screens/Join.tsx:468` | |
| L154 | The code used when the care circle was first set up. | Same screen, under the set-up code field | `src/web/screens/Join.tsx:491` | |
| L155 | Ask {admins} to open Family on their phone and tap **Let in** for {name}. | Waiting to be let in | `src/web/screens/Join.tsx:601` | |
| L156 | This screen moves on by itself once they do. | Waiting to be let in | `src/web/screens/Join.tsx:605` | |
| L157 | This phone was not let in as {name}. If that is a mistake, ask them again. Or join as a new member. | After an admin says no | `src/web/screens/Join.tsx:589` | |
| L158 | This phone is already in the care circle. / This phone is still signed in. | Opening an invite link on a phone already signed in | `src/web/screens/Join.tsx:642, 644` | |
| L159 | This phone isn't signed in to the care circle. Anyone already in the circle can send you the link from the Family screen. | No-access screen (not signed in, no link) | `src/web/screens/NoAccess.tsx:28` | |
| L160 | 1. Ask someone in the family to send you the invite link. They find it on Family, under "Invite someone". 2. Open the link on this phone. 3. Enter the family PIN, then pick your name. | No-access screen, "How to get back in" | `src/web/screens/NoAccess.tsx:33–40` | |
| L161 | If you opened a link and landed here, that link no longer works. Ask for a new one. | No-access screen, info box | `src/web/screens/NoAccess.tsx:41` | |

## Setup

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L162 | You only do this once. Then you invite the family. | Under the heading | `src/web/screens/Setup.tsx:60` | |
| L163 | The code chosen when the app was deployed. | Under "Setup code" | `src/web/screens/Setup.tsx:66` | |
| L164 | For example, Dad. The family will see this name. | Under the name of the person cared for | `src/web/screens/Setup.tsx:74` | |
| L165 | Schedules follow this time. Usually the same as this phone. | Under the time zone | `src/web/screens/Setup.tsx:84` | |
| L166 | Shown on everything you log. | Under your name | `src/web/screens/Setup.tsx:103` | |
| L167 | Everyone uses this PIN once, when they join. | Under the PIN | `src/web/screens/Setup.tsx:118` | |

## Emergency info

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L168 | What to know about {Dad} in an emergency. | Under the heading | `src/web/screens/Emergency.tsx:132` | |
| L169 | Updated {when} by {name} | Top of the page, once saved | `src/web/screens/Emergency.tsx:216` | |
| L170 | Not added | A part with nothing in it | `src/web/screens/Emergency.tsx:207, 255` | |
| L171 | From {Dad}'s schedule, as it is now. | Under "Medicines" | `src/web/screens/Emergency.tsx:228` | |
| L172 | No medicines on the schedule. | Medicines, when there are none | `src/web/screens/Emergency.tsx:230` | |
| L173 | Medicines, foods, anything else. Write "None known" if there are none. | Edit, under Allergies | `src/web/screens/Emergency.tsx:369` | |
| L174 | Like diabetes, high blood pressure, a past stroke. | Edit, under Conditions | `src/web/screens/Emergency.tsx:376` | |
| L175 | Medicines come from the schedule, so they are always current. | Edit, between Conditions and Contacts | `src/web/screens/Emergency.tsx:381` | |
| L176 | Like "GP", "Heart doctor" or "Son". | Edit, under a contact's role | `src/web/screens/Emergency.tsx:398` | |
| L177 | Any form, like "3 March 1948". | Edit, under Date of birth | `src/web/screens/Emergency.tsx:437` | |
| L178 | Blood group, preferred hospital, where the papers are kept. | Edit, under Notes | `src/web/screens/Emergency.tsx:445` | |

## Speak

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L179 | Say what you measured, like "Urine 200 mL" or "Blood pressure 130 over 85". You check it before anything is saved. | First-time sheet, before the microphone is used | `src/web/screens/Speak.tsx:163` | |
| L180 | Your recording is sent to {company} to be turned into text. This app does not keep the recording. | Same sheet | `src/web/screens/Speak.tsx:167` | |
| L181 | Your phone will ask to use the microphone. Tap Allow. | Same sheet | `src/web/screens/Speak.tsx:171` | |
| L182 | Starting the microphone. If your phone asks, tap Allow. | While the microphone starts | `src/web/screens/Speak.tsx:192` | |
| L183 | Say things like: "Urine 200 mL" / "Blood pressure 130 over 85" / "Insulin was given" | Listening sheet | `src/web/screens/Speak.tsx:295–298` | |
| L184 | Stops in 10 seconds. | Listening sheet, the last 10 seconds | `src/web/screens/Speak.tsx:308` | |
| L185 | Your phone stopped it after {n} seconds. | "The recording was cut off" sheet | `src/web/screens/Speak.tsx:219` | |
| L186 | This takes a few seconds. Nothing is saved yet. | While the words are worked out | `src/web/screens/Speak.tsx:235` | |
| L187 | Like "urine 200 ml, insulin was given". | "Type it instead" sheet, under the field | `src/web/screens/Speak.tsx:339` | |
| L188 | I did not find a reading in that. Nothing was saved. | Check sheet, nothing understood | `src/web/screens/Speak.tsx:542` | |
| L189 | **Check the number.** It is far from most readings. | Check sheet, amber, an unusual number | `src/web/screens/Speak.tsx:575` | |
| L190 | At or above the family's alert limit ({limit}). Saving it tells everyone with alerts on. | Check sheet, amber, a BP at or above the limit | `src/web/screens/Speak.tsx:583` | |
| L191 | {Name} already logged {reading} at {time}. Remove this one if it is the same. | Check sheet, amber, a likely duplicate | `src/web/screens/Speak.tsx:589` | |
| L192 | Ticks {item} {time} | Check sheet, a reading that also marks a scheduled check | `src/web/screens/Speak.tsx:567` | |
| L193 | mmHg | Fill-in sheet, under the BP fields | `src/web/screens/Speak.tsx:937, 944` | |

## Companion

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L194 | An AI, not a doctor. {Company} hears it. | Under the heading, while not talking | `src/web/screens/Companion.tsx:153` | |
| L195 | Tap Allow if asked. | While connecting | `src/web/screens/Companion.tsx:195` | |
| L196 | From the chart | Above the chart's own lines, while talking | `src/web/screens/Companion.tsx:213` | |
| L197 | This phone cannot do this. | Amber, on a phone that cannot talk | `src/web/screens/Companion.tsx:185` | |
| L198 | Telling your family in {n} seconds. | "Do you need help?" sheet | `src/web/screens/Companion.tsx:357` | |
| L199 | At {time}, on {name}'s phone. | Red "{Dad} asked for help" card on Today | `src/web/components/HelpCard.tsx:27` | |

## AI assistants (Family → AI assistants)

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L200 | Ask an assistant, such as Claude, about {Dad}'s day. | Under the heading | `src/web/screens/Assistants.tsx:84` | |
| L201 | Anyone in the family can connect their own assistant. It can read {Dad}'s chart. / No assistant can read {Dad}'s chart. | On / off state | `src/web/screens/Assistants.tsx:106` | |
| L202 | Only an admin can turn them on or off. | For a member | `src/web/screens/Assistants.tsx:120` | |
| L203 | Stopped while AI assistants are off. They work again if an admin turns them on. | Connected assistants while the setting is off | `src/web/screens/Assistants.tsx:178` | |
| L204 | A new family PIN disconnects every assistant. | Under the list | `src/web/screens/Assistants.tsx:182` | |

## Export data (Family → Export)

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L205 | Everything in {Dad}'s care chart, from the first day to now, as one ZIP file. | Under the heading | `src/web/screens/Export.tsx:74` | |
| L206 | The file holds health information. Keep it somewhere private and share it only with people who should see it. | Above the button | `src/web/screens/Export.tsx:79` | |
| L207 | Files that open in Excel, Numbers or Google Sheets. Times are {Dad}'s local time, {zone}. | Above the list of files | `src/web/screens/Export.tsx:96` | |

## Google sign-in (admins, where it is on)

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L208 | Link a Google account so only you can use admin tools, and so you can get back in on a new phone. | Info box for an admin with no Google account | `src/web/screens/Google.tsx:17` | |
| L209 | Add a second admin in case this Google account is lost. | Info box for the only admin with Google | `src/web/screens/Google.tsx:27` | |
| L210 | {email} will no longer sign you in here. On a new phone you will need the invite link and the family PIN. | Unlink sheet | `src/web/screens/Google.tsx:82` | |
| L211 | Use {email}. Admin tools then work on this phone for 30 minutes. (or "An admin here uses Google, so admin tools need it. You will link your own account next.") | "Sign in with Google" sheet before an admin tool | `src/web/screens/Google.tsx:140` | |
| L212 | You can then sign in as {name} on a new phone with this Google account. Admin tools will need it. | Link sheet | `src/web/screens/Google.tsx:207` | |

## Every screen

| # | Words | When it shows | File and line | Keep / Remove |
|---|---|---|---|---|
| L213 | Updating… | Under the heading, while a screen showing earlier content refreshes | `src/web/components/Screen.tsx:222` | |
| L214 | {used}/{limit} (a live count, like 12/40) | Under every text field with a limit | `src/web/components/Field.tsx:76` | |

214 lines.
