# Validation — 019-companion

> Nothing is built or checked.

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-1901 | CK-1901 | ⏳ | |
| FR-1902 | CK-1902 | ⏳ | |
| FR-1903 | CK-1903 | ⏳ | |
| FR-1904 | CK-1904 | ✅ | unit: the opening; CK-1901: the line on the screen |
| FR-1910 | CK-1910 | ⏳ | |
| FR-1911 | CK-1911 | ⏳ | |
| FR-1912 | CK-1912 | ✅ | unit: 45 seconds, starts again on speech, 28 and 30 minutes |
| FR-1913 | CK-1913 | ⏳ | |
| FR-1914 | CK-1914 | ⏳ | |
| FR-1920 | CK-1920 | ⏳ | |
| FR-1921 | CK-1921 | ⏳ | |
| FR-1922 | CK-1922 | ⏳ | |
| FR-1923 | CK-1923 | ⏳ | |
| FR-1930 | CK-1930 | ⏳ | |
| FR-1931 | CK-1931 | ⏳ | |
| FR-1932 | CK-1932 | ⏳ | |
| FR-1933 | CK-1933 | ⏳ | |
| FR-1934 | CK-1934 | ⏳ | |
| FR-1935 | CK-1935 | ⏳ | |
| FR-1936 | CK-1936 | ⏳ | |
| FR-1940 | CK-1940 | ⏳ | |
| FR-1941 | CK-1941 | ⏳ | |
| NFR-1901 | measured in TG-1900 | ⏳ | |
| NFR-1902 | measured in TG-1900 | ⏳ | |
| NFR-1903 | measured in TG-1900 | ⏳ | |
| NFR-1904 | measured in TG-1900 | ⏳ | |
| NFR-1905 | measured in TG-1900 | ⏳ | |
| NFR-1906 | measured in TG-1900 | ⏳ | |

## Results, 2026-12-24 (free plan, made-up person)
| What | Result |
|---|---|
| Real model, typed lines (`npm run eval:companion`): 28, English and Urdu | first run 23 of 26: one wrong number in Urdu (121 for 131) and one "on their way", both fixed; then 28 of 28. This is less than the 170 lines of NFR-1901 and NFR-1902 |
| Real voice, one computer voice, 5 turns each in English and Urdu | right; first sound 0.8 to 2.4 s |
| Through the app in Chrome with recorded voices as the microphone | greeting, date, loneliness and chest pain right; the alarm was raised and told truthfully |
| CK-1901, unit and API tests | in the gate |
| Not checked | a real phone, a real older voice, echo from the loudspeaker, television on, the paid plan, a long talk |
