---
# gstack: design-md-format=spec
name: Dad's care chart
description: A plain, legible timetable, like the medication chart on the fridge; green, amber and red mean status and nothing else; one calm blue marks what you can press.
colors:
  paper: '#EEF3F9'
  surface: '#FFFFFF'
  ink: '#14201B'
  on-ink: '#FFFFFF'
  muted: '#4A5868'
  line: '#C9D6E6'
  link: '#1D4E89'
  accent: '#1D4E89'
  on-accent: '#FFFFFF'
  later-tint: '#E3ECF7'
  done: '#1F6B45'
  done-tint: '#DDF0E4'
  due: '#F5B93A'
  due-text: '#7A4E00'
  due-tint: '#FFE9B0'
  overdue: '#A4231C'
  overdue-tint: '#FCE0DC'
  on-status: '#FFFFFF'
  on-due: '#14201B'
  dark-paper: '#0F1620'
  dark-surface: '#17212E'
  dark-ink: '#EEF2F7'
  dark-muted: '#A9B6C6'
  dark-line: '#334256'
  dark-accent: '#2A65A8'
  dark-accent-text: '#9CC4F2'
  dark-later-tint: '#1A2A40'
typography:
  display:
    fontFamily: Atkinson Hyperlegible Next
    fontWeight: 800
    fontSize: 1.875rem
    letterSpacing: -0.01em
  title:
    fontFamily: Atkinson Hyperlegible Next
    fontWeight: 700
    fontSize: 1.375rem
  body:
    fontFamily: Atkinson Hyperlegible Next
    fontSize: 1.125rem
    lineHeight: 1.4
  label:
    fontFamily: Atkinson Hyperlegible Next
    fontWeight: 700
    fontSize: 1.125rem
  mono:
    fontFamily: Atkinson Hyperlegible Mono
    fontFeature: tnum
rounded:
  sm: 8px
  md: 12px
  lg: 20px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 20px
  xl: 24px
  2xl: 32px
components:
  button-primary:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.on-accent}'
    rounded: '{rounded.md}'
  button-ghost:
    textColor: '{colors.accent}'
    rounded: '{rounded.md}'
  button-danger:
    textColor: '{colors.overdue}'
    rounded: '{rounded.md}'
  input:
    backgroundColor: '{colors.surface}'
    borderColor: '{colors.ink}'
    rounded: '{rounded.md}'
  status-band-due:
    backgroundColor: '{colors.due}'
    textColor: '{colors.on-due}'
  status-band-done:
    backgroundColor: '{colors.done}'
    textColor: '{colors.on-status}'
  status-band-neutral:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.ink}'
---

# Dad's care chart

## Overview

**Creative North Star:** The chart on the fridge. A utilitarian timetable anyone in the family can read from across the room, because the one thing to remember is "I can see in one second if Dad is OK".
**Product context:** A shared live daily care checklist for one senior, used on phones by a non-technical caretaker and family, some in other time zones. Peers: Caring Village, MyTherapy, ianacare, Medisafe.
**Mode per surface:** Every screen is Operate. There is no marketing surface.
**Reference sites:** caringvillage.com, mytherapyapp.com, ianacare.com, medisafe.com (reviewed 2026-12-06; the category uses blue/teal, pastel tints and small check circles in dense lists).
**Key characteristics:**

- A full-width status band at the top of Today says the state of the day in one sentence; none while a dose is overdue (the overdue row itself is red) or when nothing is due yet.
- Rows are a timetable: clock time first, then the item, then who did it and when.
- One calm blue accent for buttons, the tab bar and Later rows. Green, amber and red appear only as status.
- Large type everywhere; nothing under 18px.
- Words on every control; icons only accompany words.

## Colors

**Strategy:** Restrained. Ink on a soft blue paper, one calm blue accent, plus three status colours that are never used for decoration, so green, amber or red always means something.
**Light or dark:** Light by default (daytime, indoors). Dark follows the phone's setting, for the night-time insulin in a dim bedroom. Each phone can also pick Light or Dark outright (Family, This phone); Automatic, the default, follows the phone.
Primary buttons and the current tab are the accent blue (white text, 8.4:1); ghost buttons are blue outlines. A chosen choice row is ink, never blue (Choice). Rows sit on white; rows still to come (Later) sit on a pale blue tint with a blue Later chip, so the day reads as done, now and later at a glance. Blue never means a status. Status is always carried by colour plus an icon plus a word, never colour alone. The band uses solid status colours (white text on green and red, ink text on amber); rows and messages use the tints. Green is earned: it appears only when a dose was given and none was skipped. Nothing scheduled, nothing due yet, or a day with a skip gets the neutral band: surface with ink text, a 2px ink rule beneath, and a clock or info icon, never a check. In dark mode surfaces get lighter as they rise (paper, then surface) and tints are darkened versions of the same hues, not inversions.

## Typography

Atkinson Hyperlegible Next was drawn by the Braille Institute for low-vision readers: open counters and unambiguous 1/l/I and 0/O. It is the only family, used at weight 400 for body, 700 for titles and labels and 800 for screen headings. Atkinson Hyperlegible Mono is used only for clock times in the timetable column and PINs, where digits must align. Readings, totals and table numbers use the body font with tabular figures (`tabular-nums`): the mono comma is as wide as a digit and read as "4 , 630 mL". Names typed in other scripts (Arabic, Urdu and others) fall back to the phone's own fonts, never empty boxes. Both are self-hosted from npm (`@fontsource-variable/*`) so the app makes no third-party requests. Scale: 18 body and secondary, 20 buttons, 22 row titles, 30 headings, 32 band headline. Secondary text is muted in colour, never smaller. Each phone has a text size (Family, This phone): Normal, Larger (112.5%) or Largest (125%) scales the root, so every size and control grows together; every screen must still fit a 390px phone at Largest without sideways scrolling.

## Layout

One column, full width, 20px side padding, max content width 480px centred on larger screens, widening to 600px on screens 768px and wider (tablets, computers); phones are unchanged and it stays one column. Each entry in a list (a dose, a reading, an as-needed medicine, a Schedule item) is one card, at least 72px tall, with 12px of page between cards (owner 2026-12-14); other lists (settings, members, days, log lines) are rows separated by hairlines. The bottom tab bar has four tabs: Today, History, Schedule, Family, each a 24px icon above its word in a 64px bar; the current tab has a filled icon and the blue rule. One primary action per screen, full width, at the natural end of the content.

**Narrow screens and high zoom** (003 NFR-220). A row's time sits beside its text, and above it when the row is under 18rem wide (a 390px phone at Largest text, a 320px one, any phone at 200% zoom). Words are never split while they fit on a line: long names break only when one word is wider than the row; chips and tab words never wrap; a linked row's arrow sits beside its kind tag, and goes under the name with it; button labels wrap between words. Below 360px each tab is as wide as its word and the band's headline drops to 22px. Below 260px (a phone at 200% zoom) the tab words are 14px, drawn at 28; side-by-side buttons and fields go one under another; icons in messages, the band and buttons go above their words when both do not fit; screen headings are 24px. These are the only places type gets smaller to fit.

## Elevation & Depth

Nearly flat. Depth is expressed with 2px ink borders and hairlines. Entry cards have a hairline border, 12px corners and one light shadow, the only shadow in the app (owner 2026-12-14). The only raised layer is the bottom sheet, marked by a 2px top border and a dimmed page behind it. No glows.

## Shapes

8px for chips, 12px for buttons, inputs and messages, 20px for the top corners of sheets. Nothing is pill-shaped.

## Components

- **Button:** 60px tall (48px for the small in-row variant), 20px bold label. Primary is accent blue with white text; ghost is a 2px accent-blue outline; danger is a 2px red outline with red text. Focus-visible: 3px link-blue outline offset 2px. Disabled: 50% opacity and not focusable. Pending: label changes to a verb ("Joining…") and the button is disabled.
- **Field:** 56px tall, 2px ink border, label above in bold. Errors appear as a message below, not as a red border alone.
- **PIN input:** six 64px boxes, mono digits, numeric keypad.
- **Message:** tinted block with icon and sentence; error uses the overdue tint, info uses surface with a hairline border. Warning (needs attention, not an alarm: alerts off, nobody would be alerted) uses the due tint with a 6px amber rule on the left, a warning triangle and due-text.
- **Row:** time column: Dad's time in mono, the viewer's "you 9:00 PM" in the body font so it fits one line; title in 22px bold, status line beneath with chip then "who · when". A row's buttons span its full width (two lines on a phone). In a reading list Edit and Remove sit under the reading, in its column. A word in a name is never cut to make room for the kind tag: the tag drops under the name instead. A dose not due yet has an outlined Given, so the solid button always means "now". A note that needs a second look (marked and undone, already given today) is bold amber due-text with the warning icon, under the status line. On Today, a tight header (the name at title size, date and place beneath) is followed by "Log a reading", a two-column grid of one-tap buttons without plus icons (one column where the text is too large for two), then the doses (while a dose is overdue or due now, the doses come first and the grid follows them). A ghost "+ Add new" button sits beside the "Log a reading" heading and opens the Schedule item form trimmed to a reading (picks, name, unit, limits; no times): what needs doing now first (overdue, then due), then the rest in time order; as-needed medicines come right after the doses; the cards (alerts, How this works) follow, and a reading section with nothing logged today is left out. A History day uses the same dose rows and the same grid ("Add a reading", after the doses).
- **Kind tag** (D-025, IMP-096): beside the item name, icon only (the word is for screen readers, D-027), 32px square, 6px corners. Medicine: pill, #3C3489 on #EEEDFE (dark #CECBF6 on #2A2560). Insulin: syringe, #72243E on #FBEAF0 (dark #F4C0D1 on #4B1528). Exercise: walking figure, #0B5F75 on #E0F2F7 (dark #9FDCEB on #0B3442). BP check and Other: outlined in muted, no tint. Kind colours appear only in this tag and the row edge, and never mean a status.
- **Row edge** (D-033, 003 FR-283): every dose row, reading entry, as-needed card and Schedule row has an 8px bar down its left edge in its kind's colour, brighter than the tag so kinds tell apart at a glance: Medicine #6A5ACD (dark #A99CF2), Insulin #C2185B (#F08CB0), Exercise #0E8FA8 (#5CC8E0), BP check #2B3646 (#E2E8F0), Urine #8B5E34 (#D9A66B), Other #7A8794 (#7F8C9B). The row's left padding drops by 8px so its text stays in line. Each entry is its own card (12px corners, hairline border, light shadow, 12px of page between cards; owner 2026-12-14), so a new entry is plain at a glance. The background says the state on Today: red tint Overdue / Not marked, amber tint Due now, Later tint, white once given or skipped.
- **Chip:** icon + word, every state with its own icon so chips differ without colour: check Given/Done, bell Due now, warning circle Overdue/Not marked, clock Later, crossed-out circle Skipped. On a tint (Given, Due now), solid red with white text (Overdue, Not marked) on a row tinted red (over-tint), or outlined (Later, Skipped). While a tap is being saved the chip is neutral: outlined in muted, clock icon, "Saving…", and the row keeps its colour; green comes only with the server's answer. There is no red status band: the overdue row is the alarm.
- **Choice:** one-of-several as full-width 56px rows with a 2px ink border, each with a visible 24px radio circle: empty when not chosen; chosen rows are ink with on-ink words and an on-ink filled circle (16.8:1 light, 16.2:1 dark). Ink on every screen and sheet, never the accent blue (owner 2026-12-24).
- **Loading** (003 NFR-210 to NFR-212, NFR-214): the tab bar and heading stay up; under the bold word "Loading…", still grey (line-colour) skeleton shapes the size of what the screen will show: three dose rows with a button on Today and a day, rows with a time column on Schedule, two-line rows on History, Family and Schedule changes, chart blocks on Trends and a card on Report, Alerts and forms; on Today also a grey block the height of the status band. No shimmer or pulse. A screen showing its earlier content while it refreshes says "Updating…" in bold muted text under the heading.
- **Speak** (017): with "Speak to log" on, a full-width primary button with a microphone icon and the word, between the "Log a reading" heading and its grid. Its sheet says "Listening… speak now", with an 88px Stop, the seconds and an accent-blue level bar that moves with the voice. The check sheet shows the words heard, then one hairline-separated block per reading with its value at heading size, Edit and Remove under it, and one Save that names the count. A missing number is an amber message and the button becomes "Fill in". Doses given, and nothing else, are one confirmation: the names, one time, a primary "Given" and a ghost "Pick a time" (017 FR-1748). Spoken entries read "Saad, by voice".
- **Companion** (019): while it is on, a filled accent button (speech bubble and word, 48px) in the upper right corner of Today beside the name; Emergency info moves beside the date. Its screen has one 120px Talk button, then while talking the state as a word (Listening, Thinking…, Speaking), a level bar, what the AI says at title size in a bordered box, and the chart's own lines under "From the chart". Get help, solid red and 88px, is always there with the numbers to call under it. An open call for help is a red message above everything on Today with a solid red "I’m on it".
- **Sheet:** confirmation for destructive actions; the destructive button is solid red and names the thing ("Remove Ayesha"), with Cancel beneath.

## Do's and Don'ts

- Do: pair every status colour with an icon and a word.
- Do: keep all text at 18px or larger and all controls at 48px or taller.
- Do: write buttons as the outcome ("Mark insulin given", "Remove Ayesha").
- Do: show who and when on every logged item.
- Don't: use green, amber or red for anything that is not status.
- Don't: use the kind colours outside the kind tag and the row edge, or for a status.
- Don't: add a second accent colour, gradients, illustrations, or any shadow besides the entry card's.
- Don't: put anything but an entry in a card, or a card inside a card.
- Don't: use icon-only buttons or hide actions behind gestures.
- Don't: shrink text to fit; wrap it.

## Motion

- **Approach:** minimal-functional.
- **Easing:** enter(ease-out) exit(ease-out) move(ease-in-out)
- **Duration:** micro(80ms) short(200ms) medium(300ms)
- **The one authored moment:** marking an item given. The row's chip draws its check and the status band changes colour and sentence over 200ms. Respect reduced motion by switching instantly.
- **Tab swipe (003 FR-277):** on a phone the page follows the finger sideways and slides off (exit 180ms ease-out) while the next tab slides in from the other side (enter 260ms ease-out); a swipe that falls short slides back (200ms). The tab bar never moves. Reduced motion: change tab with no slide.

## Decisions Log

| Date       | Decision                                                                                                                                                                                                                                                                                 | Rationale                                                                                                                                                                                                                                                                                                                                                |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-06 | Initial design system created                                                                                                                                                                                                                                                            | /design-consultation, from mission.md, research on four category sites, and the owner's answer "I can see in one second if Dad is OK"                                                                                                                                                                                                                    |
| 2026-12-06 | Fonts self-hosted instead of Google Fonts                                                                                                                                                                                                                                                | CON-003: no third-party requests                                                                                                                                                                                                                                                                                                                         |
| 2026-12-07 | Neutral status band for empty, not-yet and skipped days                                                                                                                                                                                                                                  | Owner's test report: a green check for "Nothing scheduled" or a skipped dose reads as "Dad is fine"; green now only means doses were given (IMP-004)                                                                                                                                                                                                     |
| 2026-12-07 | Dark-mode band green #2f8f5e → #267a50; empty PIN boxes outlined in muted, not line                                                                                                                                                                                                      | Test-app audit: white band text on #2f8f5e was 4.0:1 (needs 4.5:1); #D5DAD4 box outlines were 1.3:1 against paper (needs 3:1 for a control boundary)                                                                                                                                                                                                     |
| 2026-12-07 | Bottom tab bar has four tabs (Today, History, Schedule, Family), not three                                                                                                                                                                                                               | IMP-047: the doc said three; the app has had four since History landed                                                                                                                                                                                                                                                                                   |
| 2026-12-07 | Per-phone text size (Normal, Larger 112.5%, Largest 125%) and a Light / Dark / Automatic choice                                                                                                                                                                                          | IMP-028: testers asked for larger text and a manual dark switch; both palettes already exist, Automatic stays the default                                                                                                                                                                                                                                |
| 2026-12-07 | Chips get one icon per state (bell Due now, clock Later, crossed circle Skipped)                                                                                                                                                                                                         | IMP-057: Later and Skipped were both grey outlined words; "colour plus an icon plus a word" now holds for every chip                                                                                                                                                                                                                                     |
| 2026-12-07 | Column widens to 600px from 768px; still one column, phones unchanged                                                                                                                                                                                                                    | IMP-029: a modest use of tablet width; two-column tables were left out because they break the single column                                                                                                                                                                                                                                              |
| 2026-12-07 | Choice rows show a real radio circle                                                                                                                                                                                                                                                     | IMP-059: unselected type options had no indicator                                                                                                                                                                                                                                                                                                        |
| 2026-12-08 | Calm blue accent: soft blue paper #EEF3F9, blue #1D4E89 buttons and tab bar, Later rows tinted #E3ECF7                                                                                                                                                                                   | Owner: "Right now it's black and white… make the color so that it's easier to see"; chose option B of three mockups. Status colours unchanged; every new pair is WCAG AA (lowest 5.96:1 text, 3.05:1 dark button edge)                                                                                                                                   |
| 2026-12-09 | Tab bar icons above the words; amber warning message; outlined Overdue chip; numbers in the body font                                                                                                                                                                                    | Daily review of 2026-12-09 and Critiquito: text-only tabs were slower to find; the alerts-off notice was a plain white card on Today and red on Alerts; several solid red chips under the red band read as heavy; the mono comma spaced numbers "4 , 630 mL". Status colours keep their meaning: amber is "needs attention", red stays for overdue doses |
| 2026-12-09 | Kind tags: Medicine purple, Insulin magenta, Exercise cyan; BP check and Other outlined                                                                                                                                                                                                  | Owner wanted medicines, insulin and exercise told apart by colour; chose option A (a tag beside the name) of three mockups. A second colour family, kept to the tag, so status colours keep their meaning (D-025)                                                                                                                                        |
| 2026-12-09 | Loading keeps the frame: tab bar, heading, skeleton rows; earlier content with "Updating…"                                                                                                                                                                                               | Owner's speed fixes: a bare "Loading…" page on every reload and screen load, and content jumping when it arrived. Still grey blocks, no animation (minimal-functional motion)                                                                                                                                                                            |
| 2026-12-09 | Doses first on Today; full-width row buttons; amber notes for undone and already-given doses                                                                                                                                                                                             | Independent review findings 1, 3 and 5: the overdue dose's Given was below the fold behind two cards, and an undone or moved dose looked never given. Amber stays "needs attention"; red stays the band's alarm                                                                                                                                          |
| 2026-12-10 | Kind tags show the icon only                                                                                                                                                                                                                                                             | Owner: the word repeated the name ("Insulin Insulin") and the app should be minimal and roomy. Colour and icon still tell kinds apart (D-027)                                                                                                                                                                                                            |
| 2026-12-10 | Viewer time in the body font; outlined Given before a dose is due; Today drops the section Add buttons; tab words stop at 20px                                                                                                                                                           | Independent review smaller notes: "you 9:00 PM day before" took 3 lines; a later dose had the same solid Given as a due one; Today offered two ways to add each reading; tab words nearly touched at Largest                                                                                                                                             |
| 2026-12-11 | Skeleton shapes per screen; the tab bar scrolls with the page under 480px tall                                                                                                                                                                                                           | IMP-160 and IMP-145 (daily review D10-2, D10-18; owner: "build the first group"): Trends and Report skeletons looked like dose rows; at 300% zoom the fixed bar took a large share of the screen                                                                                                                                                         |
| 2026-12-13 | Tab swipe slides with the finger                                                                                                                                                                                                                                                         | Owner: "as it swipes, make it look like it swipes, just like instagram app". A second authored motion, tied to a gesture the person makes; reduced motion switches instantly                                                                                                                                                                             |
| 2026-12-13 | Reading rows put Edit and Remove under the reading; a name's word is never cut for the kind tag; primary button edge is the accent text colour; the capsule icon is half filled                                                                                                          | Audit of 2026-12-13: at Largest on a 390px phone a reading was one character wide; "Atorvastati n" and "Paracetam ol" broke on Schedule; the dark primary button's edge was 2.73:1 on a sheet (now 8.96:1, light unchanged); the capsule read as a chain link                                                                                            |
| 2026-12-13 | Today leaner: Log a reading at the top as a two-column grid; tighter header; empty reading sections left out                                                                                                                                                                             | Owner: "the app is congested … have log a reading on the top … cleaner, leaner, easy to navigate" (D-032, 003 FR-282). One tap per reading stays; the overdue Given still fits the first screen                                                                                                                                                          |
| 2026-12-13 | Kind colour as an 8px left edge on every row; BP, Urine and Other get edge colours                                                                                                                                                                                                       | Owner: "rows be of different color shades … easy to see that this is urine reading, this is medicine"; chose "Coloured edge" over a whole-row shade so the Later tint and status colours keep their meaning (D-033)                                                                                                                                      |
| 2026-12-14 | No red status band and no "Nothing due yet" band; yesterday's not-marked doses off Today (History has them); every entry a separate card whose colour says its state (red overdue, amber due, blue later, white done); solid red Overdue chip; no "Nobody will be alerted" card on Today | Owner: "instead of showing a red banner, show it wherever you have the entry as red … we don't need a banner"; and the Nobody card was crowding Today                                                                                                                                                                                                    |
| 2026-12-24 | Choice rows are ink everywhere: 2px ink border, the chosen row ink with on-ink words; never the accent blue                                                                                                                                                                              | IMP-355: Colors said selected choices are accent blue and Components said ink, and the app drew them blue. Owner: ink everywhere. Blue stays for buttons, the tab bar and Later                                                                                                                                                                          |
