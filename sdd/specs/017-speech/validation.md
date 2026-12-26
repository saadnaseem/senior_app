# Validation — 017-speech

> Phase A built 2026-12-24. Phases: A readings, B doses, C Dad's phone. ✅ checked by a test or a
> measurement, 🟡 part checked (what is missing is named), ⏳ not checked.

**Accuracy, Workers AI (Whisper turbo + Mistral Small 3.1), 2026-12-24.** 60 phrases by 4 computer
voices: 240 recordings, 224 readings, 216 right (96.4%). No number was filled in that was not in the
text heard. One was wrong because it was misheard: "one and a half litres" as "one of the half
liters", shown as 500 mL. Half took under 2.8 s or 4.8 s (two runs), 95% under 6.6 s or 8.8 s.
Language models on the typed phrases: Mistral 98.2%, Llama 3.3 70B 94.6%, Llama 4 Scout 94.6%;
gpt-oss-120b and Qwen3 30B did not give the shape asked for.
**Accuracy, Google (gemini-transcribe-1 + gemini-3.5-flash-lite), 2026-12-24.** 60 phrases, 1 computer
voice, 10 a minute (free plan): 56 readings, 54 right (96.4%), no wrong number. Missed: one refused
as busy (503), one where the time was left for the person to pick. One more phrase, with no reading in
it, was refused by the free plan's limit during another check. Half within 1.4 s, 95% within 3.8 s.
Includes the "1 and 1/2" fix, which is not on the test app yet. Real voices not measured.

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-1701 | CK-1701: off: no button, both routes refused; non-admin cannot switch it | ✅ | api, CK-171 |
| FR-1702 | CK-1702: notice shows once per phone, before the microphone question; Not now records nothing | 🟡 | CK-171: notice before the microphone; once per phone by code, not tested |
| FR-1703 | CK-1703: refused and missing microphone each show the words, the typed box and the buttons | 🟡 | CK-172 refused; missing microphone not tested |
| FR-1710 | CK-1710: tap starts, tap stops; label and icon present | ✅ | CK-171 |
| FR-1711 | CK-1711: Cancel makes no request | 🟡 | CK-171: seconds, Stop, short tap not sent; Cancel tapped, no check that nothing is sent. CK-1711 (speak.spec.ts): a Cancel pressed as listening starts still cancels |
| FR-1712 | CK-1712: stops at 60 s and is used; interrupted recording asks first | ⏳ | built; 60 s and interruption not tested |
| FR-1713 | CK-1713: too large, wrong type and signed out each refused with the fake model never called | ✅ | api |
| FR-1714 | CK-1714: offline: button off with the reason; nothing sent on reconnect | 🟡 | built: offline is said before recording; the button itself stays on. Not tested |
| FR-1715 | CK-1715: model error, bad JSON twice and 15 s timeout each save nothing and offer Try again | 🟡 | api: bad answer twice, one retry; phone waits 45 s (unit). 25 s server timeout not tested; busy company asked 3 times (api) |
| FR-1716 | CK-1716: typed text gives the same cards as the same words spoken; no audio sent | ✅ | api, CK-171 |
| FR-1720 | CK-1720: the owner's own sentence gives urine 100 mL and BP 100/70; 10 readings accepted, the 11th listed as not saved | ✅ | unit, api, eval |
| FR-1721 | CK-1721: the model request holds only the text, item names and units; an instruction in the text changes nothing | ✅ | api; instruction phrase in eval |
| FR-1722 | CK-1722: fake model returns 150 for "100 ml": field is empty; half a litre is 500 mL | ✅ | unit |
| FR-1723 | CK-1723: 2,001 mL and 85/130 carry the typed form's messages and block Save | ✅ | unit |
| FR-1724 | CK-1724: one-number BP leaves the bottom empty; two amounts leave it empty | 🟡 | unit; two amounts for one reading not tested |
| FR-1725 | CK-1725: no time, at 8, an hour ago, yesterday 9 PM, this morning, a future time; viewer in another zone; both daylight-saving days | 🟡 | unit; daylight-saving days not tested here |
| FR-1726 | CK-1726: "has not passed urine" gives no card | ✅ | unit, eval; silence and noise gave nothing |
| FR-1727 | CK-1727: question, advice and schedule change listed as not saved | ✅ | unit, eval |
| FR-1730 | CK-1730: cards, Edit, Remove, count on the button | ✅ | CK-171 |
| FR-1731 | CK-1731: no row in the database before Save | ✅ | api |
| FR-1732 | CK-1732: 190 over 125 and 1,900 mL carry the note | ✅ | unit |
| FR-1733 | CK-1733: one bad card saves none; same requestId twice saves once | ✅ | api |
| FR-1734 | CK-1734: same value within 10 min named with who and when; at 11 min not | ✅ | api |
| FR-1735 | CK-1735: entry on the second phone within 3 s, "by voice" in all four places, BP limit alert sent, Undo works | 🟡 | api: Today, History, activity. Export, BP alert, Undo and the second phone not tested for spoken entries |
| FR-1736 | CK-1736: a card in kg for a day in lb saves nothing, opens with lb and waits | ✅ | api; speak.spec.ts |
| FR-1740 | CK-1740: named dose, due first, next, unclear name lists choices | ✅ | unit, api, screen CK-1740, real Gemini |
| FR-1741 | CK-1741: "morning medicines done" leaves insulin out and names it | ✅ | unit, real Gemini |
| FR-1742 | CK-1742: early, repeat, units and as-needed questions appear on the card | ✅ | unit, api, screen |
| FR-1748 | CK-1748: two late medicines are one confirmation; Given saves both now; Pick a time moves both; one early dose is one "Yes, given" | ✅ | unit, screen |
| FR-1743 | CK-1743: already given dose not saved again; marked before Save | ✅ | unit, api, screen |
| FR-1744 | CK-1744: undo and skip | ✅ | unit, api, real Gemini |
| FR-1745 | CK-1745: not given, plans and questions propose nothing | ✅ | unit, real Gemini |
| FR-1746 | CK-1746: a spoken reading ticks its check | ✅ | unit, api, by voice |
| FR-1747 | CK-1747: all or none, by voice everywhere | ✅ | api, by voice |
| FR-1750 | CK-1750: code works once, expires at 10 min; Dad's session is refused every other route | ⏳ | |
| FR-1751 | CK-1751: second-person words; "Dad, by voice" | ⏳ | |
| FR-1752 | CK-1752: switched-off phone refused on its next call | ⏳ | |
| NFR-1701 | eval run: right %, unsaid numbers, false readings | 🟡 | Workers AI passes the bar with computer voices (above). Google passes too, 1 voice; real voices not measured |
| NFR-1702 | timed on the test app | 🟡 | Workers AI: half under 5 s, but 95% up to 8.8 s with 10 at once. Google: 95% within 3.8 s. Not timed from a phone |
| NFR-1703 | storage and captured logs searched for a marker phrase; no gateway | ✅ | api: database and log searched |
| NFR-1704 | 21st recording in an hour refused; week's usage | 🟡 | api: hourly cap; daily cap and a week of use not checked |
| NFR-1705 | axe; VoiceOver pass | 🟡 | axe in CK-171, CK-172; VoiceOver not done |
| NFR-1706 | build report | ✅ | 145.7 kB gz at the join screen (CK-14) |

## Spoken all the way through, 2026-12-24
Real app in Chrome, a computer voice as the microphone, real Gemini, a made-up person: 7 sentences, 9 readings
(blood pressure, urine, blood sugar; two sentences about yesterday). Right number, day and time in the database,
Today, History, the day and Trends: 9 of 9. Two runs before that each lost one sentence, never a wrong number: once
Google took over 5 s, once it was busy (503). Hence one try 10 s and up to 3 tries (FR-1715).

## Doses, 2026-12-24
`scripts/speech/doses.ts`, real Gemini, typed sentences: 48 and 49 of 50 right in two runs. "Everything this
morning is done" gives the morning items, never insulin. The misses, "His heart pills were given" and "He took one
pill", save nothing. Readings again after the change of instructions: 56 of 56. By voice through the real app (computer voice, a
made-up person): insulin, metformin and a BP check ticked from one sentence, aspirin skipped, metformin undone, insulin
said twice shown as already marked. Not tried: a real phone, a real voice.
An outside review of the rules found ten faults before release (a group ignoring "except", units said in the next
sentence, one pill read as all of them, a yes to an as-needed question reused); each is fixed and has a test.
