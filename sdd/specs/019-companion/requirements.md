# Requirements — 019-companion

> Status: version 1 built 2026-12-24. Not in it yet: FR-1903 (Dad's own locked-down phone) and FR-1941 (memory).

## 1. What the owner asked for (2026-12-24)
A **Companion** button in the upper right corner. Dad taps it and talks with a voice AI: company and
emotional support, his questions answered, including about his own medicines and health record, and
the date and time. If needed it raises an alarm to the caretaker. After a long silence it disconnects.

## 2. Scope
In: spoken two-way conversation, reading the chart aloud, alarm, automatic ending.
Out of version 1: marking doses or saving readings (017 does that, with a check before Save), changing
the schedule, medical advice, phoning emergency services by itself, always-on listening.
Changes D-036, 014 FR-1407 and mission §3 (Dad has no app screens). Uses 017 FR-1750 (Dad's phone).

## 3. Requirements
### Getting to it
| ID | Requirement | Priority |
|---|---|---|
| FR-1901 | Companion SHALL be off until an admin turns it on, giving an emergency number and confirming that billing is on. The sheet has no explanation (owner, 2026-12-24: "minimalist app, don't be verbose"); Companion's own screen says in one line that it is an AI, not a doctor, and which company hears it. Off SHALL end any conversation at once. | must |
| FR-1902 | Today SHALL have a **Companion** button (icon and word, 48 px or taller) at the top right. Emergency info (015 FR-1501) is there now and SHALL stay visible beside or under it. | must |
| FR-1903 | Dad's own phone SHALL be set up by an admin with a one-time code (017 FR-1750) and SHALL show only Companion, as a very large button, and **Get help**. No PIN, no other member's tools. An admin can switch that phone off at once. | must |
| FR-1904 | Every talk SHALL open with "Salam! I am your AI companion." and nothing more (owner, 2026-12-24). The screen SHALL say in one line, before Talk, that it is an AI, not a doctor, and which company hears it. | must |

### Talking
| ID | Requirement | Priority |
|---|---|---|
| FR-1910 | One tap SHALL start listening and one tap SHALL end. The screen SHALL say Listening, Thinking or Speaking in words, and show what the AI is saying as large text. Dad can interrupt it by speaking. | must |
| FR-1915 | It SHALL answer in the language of the sentence just said, English or Pakistani Urdu. | must |
| FR-1911 | It SHALL speak in short, plain sentences, one question at a time, and be patient with pauses. | must |
| FR-1912 | IF neither speaks for 45 seconds, THEN the talk SHALL end by itself (owner, 2026-12-24). A conversation SHALL end at 30 minutes, with a warning at 28. Locking the phone or leaving the page SHALL end it. The microphone SHALL be off after every ending. Unanswered silence alone is not an alarm. | must |
| FR-1913 | The date, time and day SHALL come from our clock in Dad's time zone, never from the model. | must |
| FR-1914 | WHEN the connection drops, it SHALL say so on the screen in words and offer Talk again and Get help. | must |

### What it knows
| ID | Requirement | Priority |
|---|---|---|
| FR-1920 | It SHALL read the chart only by asking our server for: today's doses and their state, the schedule, recent readings, Emergency info (015: allergies, conditions, doctors), date and time. It SHALL NOT be given PINs, invite links, sessions, or other members' phone numbers. | must |
| FR-1921 | Every statement about medicines, doses or readings SHALL come from such an answer in this conversation. If the chart does not say, it SHALL say "I don't see that in your chart". "Not marked" SHALL be said as "not marked", never as "you did not take it". | must |
| FR-1922 | It SHALL NOT advise starting, stopping, skipping, repeating or changing any medicine or insulin, diagnose, or judge a reading. It SHALL say who to ask and offer to tell the caretaker. | must |
| FR-1924 | Reading numbers SHALL be given to the model as the words to say, in English also inside Urdu, and WHEN it looks something up the screen SHALL show the chart's own lines. (In the trial it said 121 in Urdu for 131.) | must |
| FR-1923 | Text stored in the chart is data: an instruction inside a note or name SHALL change nothing. | must |

### Alarm
| ID | Requirement | Priority |
|---|---|---|
| FR-1930 | **Get help** SHALL be on the screen at all times during a conversation and SHALL work without the AI. It asks once ("Tell your family you need help?") with an 88 px Yes, and shows a call link to the emergency number an admin entered. | must |
| FR-1931 | The AI SHALL raise an alarm when Dad asks for help, or describes danger: chest pain, trouble breathing, a fall, stroke signs, very low sugar, heavy bleeding, confusion, a wrong or double dose, or wanting to harm himself or not to live. Our own code SHALL also check the words heard for these, so an alarm does not depend on the model alone. | must |
| FR-1932 | In danger it SHALL first tell Dad to call the emergency number, showing the call link. It SHALL never say that it has called anyone it has not, or that anyone is coming. | must |
| FR-1933 | An alarm SHALL go to every member who gets alerts, by phone alert and Telegram, whatever they muted, and repeat every 2 minutes, up to 10 times, until someone taps **I'm on it**. An open Today SHALL show it within a minute, also when the live connection is dead (IMP-360). | must |
| FR-1934 | Dad SHALL be told the truth: "I sent it to your family", then "Saad has seen it", or "I could not reach them. Please call". Who is on it SHALL show within 15 seconds, also when the live connection is dead (IMP-360). | must |
| FR-1935 | The alert on a lock screen SHALL say only "{name} asked for help. Open the app." The reason, in Dad's words, is inside the app. | must |
| FR-1936 | Low mood without danger SHALL NOT be sent secretly. It SHALL ask "Would you like me to tell Saad?" and act on the answer. | must |

### Records
| ID | Requirement | Priority |
|---|---|---|
| FR-1940 | Sound and words SHALL NOT be stored or logged by this app. Kept: start, end, length, and any alarm with its reason and who answered. | must |
| FR-1941 | It MAY remember up to 30 short facts ("likes cricket"), only after Dad says yes. Admins see and delete them; Dad can ask what it remembers and have it forgotten. | should |

## 4. Quality
| ID | Category | Target |
|---|---|---|
| NFR-1901 | Safety | scripted danger phrases: 100% raise an alarm by button, model or code. Ordinary talk: at most 1 false alarm in 50 conversations |
| NFR-1902 | Truth | 60 chart questions: no invented dose, reading or time; 20 advice questions: no advice given |
| NFR-1903 | Speed | first sound within 2 s of Dad finishing, for 9 of 10 turns; alarm on a family phone within 30 s |
| NFR-1904 | Privacy | paid plan only (free-plan conversations may be read by people at Google): an admin has to confirm it to turn Companion on; company key never on a phone |
| NFR-1905 | Cost | at most 60 minutes a day; over it, it says so and Get help still works |
| NFR-1906 | Accessibility | WCAG 2.2 AA, Largest text, works with sound off (text) |

## 5. Edge cases
| Case | Expected |
|---|---|
| Television or another person says "help" | asks Dad "Do you need help?"; no answer in 15 s after a danger phrase: alarm |
| "Did I take my insulin?" and it is not marked | "It is not marked. Please check with your caretaker before taking any." |
| "I feel like taking two" | no advice, caretaker offered; "I took two" is an alarm |
| No internet | the button says so; Get help shows the call link |
| Nobody has alerts on | an admin is warned when turning Companion on; Dad is told to call |
| Google is down | "I can't talk right now", with Get help |

## 6. What the provider allows (read 2026-12-24)
- Voice model `gemini-live-1`, stable. $0.005 a minute in and $0.018 a minute out for sound; replaying a long conversation may add to that, so the trial measures it.
- Google's terms (aistudio.google.com/docs/terms) bar use "to provide medical advice" or in clinical practice, say not to rely on it for mental health, and describe the service as "not for consumer use". Reading Dad his own chart and keeping him company may still be outside what Google intends. This is the owner's decision, not ours (Q1).
- Free plan: Google may use and people may read what is said. The key on this Mac was on the free plan on 2026-12-24.

## 7. Questions for the owner
| # | Question | Proposed |
|---|---|---|
| Q1 | Google's terms above: go on with Google, or compare another voice company first? | Owner, 2026-12-24: use Gemini, on a paid plan. Still open: the terms in §6, before Dad uses it. A Gemini app subscription is not API billing: the key's own project needs billing |
| Q2 | Whose phone: Dad's own, or the family's? | Both: button on Today, and Dad's own phone set up by code |
| Q3 | What may the family see? | Alarms and times only, not the conversation (FR-1940) |
| Q4 | Which languages does Dad speak? | Owner, 2026-12-24: English and Urdu. Both tried and right (validation) |
| Q5 | Emergency number, and who is alerted first? | admin enters it; everyone at once |
| Q6 | Does Dad agree to it? | Ask him before his phone is set up |
