# Validation — 018-google-admin

> 2026-12-24: "✅ local" was checked by the automated tests on a local server with a stand-in for
> Google. Nothing here has met the real Google, a deployed app or a real phone yet (TG-1800).

| ID | Check | Verdict | Evidence |
|---|---|---|---|
| FR-1801 | CK-1801: without the two secrets no button, `/auth/google/*` is 404, whole existing suite green | ✅ local | `tests/api/google.test.ts`: routes 404, nothing in `/api/me`, setup status or the PIN answer with neither or one secret; turned off again, admin tools work. Existing suites run with Google off |
| FR-1802 | CK-1802: the authorize URL asks only for `openid email profile` | ✅ local | `tests/api/google.test.ts` |
| FR-1810 | CK-1810: admin links from Family; Cancel links nothing; Link shows the email on Family | ✅ local | `tests/api/google.test.ts`; `tests/e2e/google.spec.ts` CK-1810 |
| FR-1811 | CK-1811: same email with a different `sub` is a different account; a member named like the Google name is not linked | ✅ local | `tests/api/google.test.ts` |
| FR-1812 | CK-1812: second member linking the same account refused with the other name; second account on one member refused | ✅ local | `tests/api/google.test.ts` (also two tabs); `tests/e2e/google.spec.ts` CK-1813 |
| FR-1813 | CK-1813: non-admin links; is still not an admin | ✅ local | `tests/api/google.test.ts`; `tests/e2e/google.spec.ts` CK-1813 |
| FR-1814 | CK-1814: unlink works; last linked admin refused | ✅ local | `tests/api/google.test.ts`; `tests/e2e/google.spec.ts` CK-1814 |
| FR-1820 | CK-1820: both entry points present, below the PIN path | ✅ local | `tests/e2e/google.spec.ts` CK-1820 (join, below Continue), CK-1821 (signed-out start) |
| FR-1821 | CK-1821: linked account on a fresh phone gets a session with no PIN and no Let in; phone recorded | ✅ local | `tests/api/google.test.ts` (the phone keeps its mark and counts as used); `tests/e2e/google.spec.ts` CK-1821 |
| FR-1822 | CK-1822: unlinked account creates nothing (no member, no session) and sees the message | ✅ local | `tests/api/google.test.ts`; `tests/e2e/google.spec.ts` CK-1822 |
| FR-1823 | CK-1823: session rows carry `pin` or `google` | ✅ local | `tests/api/google.test.ts` |
| FR-1830 | CK-1830: with one linked admin, each admin route refuses a PIN session with `google_needed`, passes a Google session, passes a PIN session confirmed 29 min ago, refuses at 31 min | ✅ local | `tests/api/google.test.ts` (13 admin calls; 29 and 31 minutes); `tests/e2e/google.spec.ts` CK-1830 |
| FR-1831 | CK-1831: with no linked admin, admin routes work as before and the notice shows | ✅ local | `tests/api/google.test.ts`; `tests/e2e/google.spec.ts` CK-1810 (notice) |
| FR-1832 | CK-1832: newly made admin is refused admin routes until linked | ✅ local | `tests/api/google.test.ts` |
| FR-1833 | CK-1833: remove, demote and unlink of the last linked admin refused; second-admin hint shows | ✅ local | `tests/api/google.test.ts` (demote, remove, leave); `tests/e2e/google.spec.ts` CK-1810 (hint), CK-1814 (unlink) |
| FR-1834 | CK-1834: doses, readings, schedule, export, report work on a PIN session with a linked admin present | ✅ local | `tests/api/google.test.ts`; `tests/e2e/google.spec.ts` CK-1834 |
| FR-1835 | CK-1835: PIN session refused once an admin is linked; 10,000 made PINs hold no easy one | ⏳ not built | TG-1808 waits for Q5 |
| FR-1836 | CK-1836: shown once; no route returns it later; other phones still signed in | ⏳ not built | TG-1808 waits for Q5 |
| FR-1837 | CK-1837: share text has the link and no PIN | ⏳ not built | TG-1808 waits for Q5 |
| FR-1840 | CK-1840: setup-code recovery works before any link, refused after | ✅ local | `tests/api/google.test.ts`; `tests/e2e/google.spec.ts` CK-1840 |
| FR-1841 | CK-1841: the README command clears links on a local database; circle is back under FR-1831 | ✅ local | `tests/api/google.test.ts` runs the statements read from README.md against the test database; the `wrangler` command itself was not run |
| FR-1850 | CK-1850: full-page redirect; no Google script in the built page; CSP unchanged | ✅ local | `tests/api/google.test.ts`; `tests/e2e/google.spec.ts` CK-1850. Real Google and real phones: TG-1800 |
| FR-1851 | CK-1851: wrong, missing and replayed `state` refused; cookie is `__Host-`, HttpOnly, Lax, cleared after | ✅ local | `tests/api/google.test.ts` (also 10 minutes by the server clock) |
| FR-1852 | CK-1852: bad signature, wrong `iss`, wrong `aud`, expired, wrong `nonce`, `email_verified` false each refused | ✅ local | `tests/api/google.test.ts` |
| FR-1853 | CK-1853: no Google token in any table after sign-in | ✅ local | `tests/api/google.test.ts` reads every table and cookie |
| FR-1854 | CK-1854: cancel at Google returns with a message; 11th start from one phone in 15 min is locked | ✅ local | `tests/api/google.test.ts` (cancel, Google down, 11th start per phone, 31st per network); `tests/e2e/google.spec.ts` CK-1854; `tests/unit/sw.test.ts` (the kept page never answers `/auth/`) |
| FR-1855 | CK-1855: (if built) code from Safari starts the session in the app once; reuse and expiry refused | ⏳ not built | only if TG-1800 says so |
| FR-1860 | CK-1860: `/privacy` opens signed out; linked from join and setup | ⏳ not built | TG-1805 waits for Q3 |
| NFR-1801 | secrets in logs and URLs | ✅ local | `tests/api/google.test.ts` reads the captured logs and our addresses; `tests/e2e/google.spec.ts` CK-1810 reads the final address |
| NFR-1802 | callback CPU on the test app | ⏳ not checked | needs the test app (TG-1800) |
| NFR-1803 | bundle size; dependency list | ✅ local | 2026-12-24 build: first script 102.6 kB gz, `Google` 1.6 kB gz on demand; the one new line in `package.json` is `jose` |
| NFR-1804 | axe | ✅ local | `tests/e2e/google.spec.ts`: axe with no violations on Family, join, signed out, claim and every Google sheet. `/privacy` is not built |
| NFR-1805 | migration | ✅ local | `tests/api/google.test.ts` |
| NFR-1806 | existing e2e suite unedited and green | ✅ local, one test aside | The existing browser suite, unedited, with Google off (Chrome, in parts, 2026-12-24): all pass but `improvements.spec.ts` CK-259b (003 FR-259), which fails the same way on the base commit 9468541. `tests/e2e/google.spec.ts` CK-1820: with Google on, join, Today, History and Schedule never mention it to a member |
