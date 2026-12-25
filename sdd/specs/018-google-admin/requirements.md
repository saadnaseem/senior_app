# Requirements — 018-google-admin

> Status: approved 2026-12-23 (owner: "Approve defaults") · Owner asked on 2026-12-20 for "Google account
> login and using the Google account, the person would have administrator access", after the
> independent review. Decision D-037 (amends D-001 and the mission non-goal "no social
> login").

## 1. Summary
An admin can sign in with their Google account. The Google account becomes the admin's key: admin
tools (remove people, change the PIN, make a new invite link, make admins) need a Google sign-in,
and an admin on a new or cleared phone gets back in with Google instead of the deployment's setup
code. **Nothing changes for the caretaker and the family**: they still join with the invite link,
their name and the family PIN, and never see a Google screen. This spec keeps one circle per
deployment; 016 builds on it for many circles.

## 2. Links
D-037 (amends D-001, D-028). Builds on 001 (members, sessions, FR-019/021 admin checks,
FR-056–060 claim once and owner recovery, FR-062 headers, FR-066 origin check). Needed by 016.
Tech stack §5 (auth), §10 (dependency policy), §11 (security bar).

## 3. Functional requirements

### Turning it on
| ID | Requirement | Priority |
|---|---|---|
| FR-1801 | Google sign-in SHALL be on only where the deployment has `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` set. WHERE they are absent, THE app SHALL show no Google button and serve no `/auth/google/*` route, and everything SHALL work as it does today. | must |
| FR-1802 | THE app SHALL ask Google only for `openid`, `email` and `profile`. It SHALL never ask for Drive, Calendar, contacts or any other scope. | must |

### Linking a Google account to a member
| ID | Requirement | Priority |
|---|---|---|
| FR-1810 | Family → "This phone" SHALL show an admin "Sign in with Google" WHILE their member has no Google account linked. After Google returns, THE app SHALL show "Link {email} to {member name}?" with Cancel first and Link, and link only on Link. | must |
| FR-1811 | A Google account SHALL be identified by Google's `sub` value only. The email and name SHALL be stored for display and never used to find, match or link a member. THE app SHALL never link a member to a Google account because their names or emails look alike. | must |
| FR-1812 | One Google account SHALL link to at most one active member of a circle, and one member to at most one Google account. A second link SHALL be refused: "{email} is already linked to {other name}." | must |
| FR-1813 | Any member, admin or not, MAY link a Google account the same way (so they can get back in on a new phone, FR-1821). Linking SHALL NOT make a member an admin. | should |
| FR-1814 | A linked member SHALL see their Google email on Family and an "Unlink Google" action. Unlinking SHALL be refused for the last Google-linked admin: "Link another admin first." For an admin, Unlink SHALL follow FR-1830 like any admin tool (D-050). | must |

### Signing in with Google
| ID | Requirement | Priority |
|---|---|---|
| FR-1820 | The join screen (after the invite link, before the PIN) and the signed-out start screen SHALL offer "Admin? Sign in with Google" as a secondary action below the PIN path. | must |
| FR-1821 | WHEN a Google account linked to an active member signs in, THE app SHALL start a session for that member on this phone without the PIN, without the invite link and without an admin's "Let in" (amends FR-057 for linked members). The phone SHALL then count as used by that member (FR-056). | must |
| FR-1822 | WHEN a Google account that is linked to no member signs in, THE app SHALL change nothing and say: "This Google account is not linked to anyone in this family. Join with the invite link and PIN, then link it in Family." | must |
| FR-1823 | A session SHALL record how it was started: `pin` or `google`. | must |

### Admin powers
| ID | Requirement | Priority |
|---|---|---|
| FR-1830 | Once at least one admin of the circle has linked Google, admin routes (FR-021: remove a member, make or remove an admin, change the PIN, make a new invite link, let a phone in, the BP limit, the summary hour, 014's switch) SHALL need a session that was started with Google, or a `pin` session whose member confirmed with Google in the last 30 minutes. Otherwise they SHALL be refused with `google_needed` and the screen SHALL say "Sign in with Google to use admin tools." Seeing the list of phones waiting to be let in SHALL NOT need it; letting one in does (D-050). | must |
| FR-1831 | WHILE no admin of the circle has linked Google, admin routes SHALL work as today, and admins SHALL see a notice on Family: "Link a Google account so only you can use admin tools, and so you can get back in on a new phone." | must |
| FR-1832 | Making a member an admin SHALL still be one tap by an admin. The new admin SHALL see FR-1831's notice until they link; until then FR-1830 applies to them. | must |
| FR-1833 | THE app SHALL refuse to remove, demote or unlink the last Google-linked admin, or let them leave (D-050), and SHALL suggest a second admin on Family WHILE only one admin is linked: "Add a second admin in case this Google account is lost." | must |
| FR-1834 | Reading the chart, marking doses, readings, the schedule, alerts on one's own phone, export and the report SHALL NOT need Google for anyone. | must |

### PIN and invites made by the admin (owner, 2026-12-24)
| ID | Requirement | Priority |
|---|---|---|
| FR-1835 | "Make a new PIN" and "Make a new invite link" SHALL be admin tools under FR-1830. THE app SHALL make the 6-digit PIN itself, at random, never an easy one (all the same digit, a run such as 123456); an admin MAY type their own instead. | must |
| FR-1836 | A new PIN SHALL be shown once, large, with Copy, and "Write it down: it cannot be shown again." It stays stored as a hash only. A new PIN SHALL sign out every phone except the one it was made on, drop their alerts and disconnect every AI assistant (D-044, 001 FR-017, 014 FR-1405; corrected 2026-12-24, IMP-356: this row said phones stay signed in). | must |
| FR-1837 | THE share message for an invite SHALL hold the link and never the PIN, and SHALL tell the admin to give the PIN by phone or in person. | must |

### Recovery
| ID | Requirement | Priority |
|---|---|---|
| FR-1840 | The setup code SHALL keep working to create the circle (FR-002). Owner recovery with the setup code (FR-060) SHALL keep working only WHILE no admin has linked Google; after that it SHALL be refused: "Sign in with Google instead." | must |
| FR-1841 | IF every Google-linked admin has lost access to their Google account, THEN the deployment's owner SHALL be able to clear the links with a documented `wrangler d1 execute` command (README), which puts the circle back under FR-1831. There SHALL be no in-app path for this. | must |

### The sign-in itself
| ID | Requirement | Priority |
|---|---|---|
| FR-1850 | Sign-in SHALL be the OpenID Connect authorization-code flow as a full-page redirect (no popup, no Google script on our pages): `/auth/google/start` → Google → `/auth/google/callback`, which checks the account and hands over to `/api/google/finish`, where the phone's own mark can be read (D-050). | must |
| FR-1851 | Each attempt SHALL carry a random `state`, a `nonce` and a PKCE verifier (S256), kept in a signed, HttpOnly, `SameSite=Lax`, `__Host-` cookie that lasts 10 minutes and is cleared on return. A callback whose `state` does not match SHALL be refused and change nothing. | must |
| FR-1852 | THE callback SHALL verify the ID token: signature against Google's published keys, `iss` (`https://accounts.google.com` or `accounts.google.com`), `aud` equal to our client id, `exp`, and `nonce`. It SHALL refuse an account whose `email_verified` is not true. | must |
| FR-1853 | THE app SHALL keep no Google access or refresh token after the callback. | must |
| FR-1854 | A failed or cancelled sign-in SHALL return to the screen it started from with a plain message and no change. `/auth/google/*` SHALL be limited to 10 starts per phone and 30 per network in 15 minutes (the 001 counters' pattern). | must |
| FR-1855 | IF Google sign-in from the installed iPhone app returns in Safari instead of the app (TG-1800 decides), THEN the Safari page SHALL show a one-time code of 8 characters, valid for 10 minutes, and the app SHALL offer "Enter code from Safari" that starts the same session there. Codes SHALL be one use and limited like FR-1406. **Not built, on purpose: it waits for the real-iPhone trial (TG-1800). Only if that trial shows the sign-in returning in Safari is it built (TG-1806); otherwise it is dropped.** | should |

### Pages Google requires
| ID | Requirement | Priority |
|---|---|---|
| FR-1860 | THE app SHALL serve `/privacy`: what is stored (the chart, names, Google email and name for linked members), where (Cloudflare), who can see it (the family), that there is no advertising or analytics, how to export and how to delete. It SHALL be reachable signed out and linked from the join and setup screens. (2026-12-24, IMP-335) It SHALL also say what is sent to other companies: phone alerts through the phone or browser maker's alert service, Telegram alerts through Telegram, and what is spoken to Speak (017) and Companion (019) to Google's Gemini model once an admin turns them on. It SHALL say only what the code does; a change to what is stored or sent changes the page with it. | must |

## 4. Non-functional
| ID | Requirement | Threshold | Measured by |
|---|---|---|---|
| NFR-1801 | Secrets | no client secret, code, `state`, ID token, `sub` or email in logs or URLs of our own pages (Google's `code` and `state` in the callback URL excepted); the callback answers with a redirect so they leave the address bar | tests read captured logs; e2e reads the final URL |
| NFR-1802 | CPU | the callback fits the free plan's 10 ms CPU limit | measured by hand on the deployed test app with the real Google (TG-1800), from the Worker's CPU time; a local test cannot measure it. Not measured yet |
| NFR-1803 | Size | client JS stays ≤ 200 kB gz; the only new server dependency is `jose` | build report; tech-stack §10 |
| NFR-1804 | Accessibility | WCAG 2.2 AA on the new buttons, the link sheet and `/privacy` | axe in e2e |
| NFR-1805 | Data kept | migration only adds tables and nullable columns; no existing row changes | migration test |
| NFR-1806 | Family unchanged | a member with no Google account sees no new step in join, Today, History or Schedule | existing e2e suite green, unedited |

## 5. Data
| Table | Columns |
|---|---|
| app_user (new) | id, google_sub (unique), email, display_name, created_at, last_sign_in_at |
| member | + user_id (null; references app_user). Unique on (circle_id, user_id) where user_id is not null and removed_at is null |
| session | + auth_method (`pin` default, `google`), + google_confirmed_at (null) |
| auth_handoff (new, FR-1855 only; not created until TG-1806) | code_hash, member_id, created_at, used_at |

## 6. Out of scope
- More than one circle, creating a circle with Google, a circle switcher (016).
- Apple, Microsoft or email sign-in. Passkeys.
- Google sign-in for the AI assistant connect page (014 keeps its own).
- Google One Tap, the Google button script, FedCM.
- Restricting sign-in to one Google Workspace domain.

## 7. Open questions for the owner
| # | Question | Default (approved 2026-12-23 unless marked open) |
|---|---|---|
| Q1 | Must admin tools need Google (FR-1830), or is Google only a second way in? | Needed, once one admin has linked: this is what "the Google account has administrator access" means |
| Q2 | May non-admins link Google too (FR-1813)? | Yes |
| Q3 | Which domain and app name go on Google's consent screen and `/privacy`? Brand verification needs a domain you own, not `workers.dev`. | Decide before TG-1805; until then the consent screen shows the unverified-app name |
| Q5 (open, 2026-12-24) | One PIN for the whole family (as today), or a different PIN for each person? | One PIN: nothing new to remember, and "claim once" (D-028) already stops one person logging as another |
| Q4 | Keep the 30-minute "confirm with Google" for PIN sessions, or always require a Google-started session? | Keep: an admin's everyday phone stays on its PIN session |
