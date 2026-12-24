# seniorApp

A shared, live daily care checklist for one person, used by family and a caretaker on their phones.
Built spec-first: see `sdd/` for the mission, tech stack, roadmap and each feature's spec.

**Status:** every roadmap feature (001–010) is built and deployed. Real-phone checks are next.

## Run it locally

Node 22 or newer.

```bash
nvm use
npm install
cp .dev.vars.example .dev.vars   # then edit SETUP_CODE and SESSION_SECRET
npm run dev                      # http://localhost:8787
```

Open the app, set up the circle with your setup code, then share the invite link.

## Checks

```bash
npm run typecheck && npm run lint && npm test
npm run e2e
```

## Deploying

Live at https://dads-care-chart.saad455.workers.dev (D1 database `dads-care-chart`, id in `wrangler.jsonc`).

- Update: `npm run deploy` (builds, applies new migrations to the remote database, deploys).
- Secrets are set with `npx wrangler secret put NAME` from this folder, on Node 22.12+
  (`source scripts/use-node.sh` first if `node -v` is older). `SETUP_CODE` and `SESSION_SECRET` are required;
  setup is refused until `SETUP_CODE` is set. Secrets apply at once, with no redeploy.
- New install elsewhere: `wrangler d1 create dads-care-chart`, put the id in `wrangler.jsonc`, set the
  secrets, then `npm run deploy`.

### Alerts (optional, but they are the point)

- **Phone alerts:** run `node scripts/vapid.mjs` once and set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`
  and `VAPID_SUBJECT` (`mailto:` your address) with `wrangler secret put`. Keep the private key secret;
  changing the keys signs everyone's phones out of alerts.
- **Telegram:** create a bot with @BotFather, set `TELEGRAM_BOT_TOKEN`, add the bot to the family group,
  send a message there, then an admin opens **Family → Alerts → Find my group**.
- The reminder sweep runs every minute from the cron trigger in `wrangler.jsonc`. Locally, trigger it
  with `curl "http://localhost:8787/cdn-cgi/handler/scheduled"` while running `wrangler dev --test-scheduled`.
- iPhone: alerts work only after **Share → Add to Home Screen** and opening the app from there.

### Google sign-in for admins (optional)

An admin can link a Google account and then needs it for admin tools (feature 018). Off until both secrets are set.

1. In Google Cloud, make a project, set up the OAuth consent screen with the scopes `openid`, `email` and `profile`
   only, and create an OAuth client of type **Web application**. Its one authorized redirect URI is
   `<this app's address>/auth/google/callback`.
2. `npx wrangler secret put GOOGLE_CLIENT_ID`, then `npx wrangler secret put GOOGLE_CLIENT_SECRET`.
   Removing either one turns Google off, and admin tools work with the PIN again.
3. In the app: **Family → This phone → Sign in with Google**, then **Link**. Link a second admin too.

**Every linked admin lost their Google account?** Clear the links; admin tools then work with the PIN until an admin
links again (018 FR-1841). There is no way to do this in the app.

```bash
npx wrangler d1 execute dads-care-chart --remote --command "UPDATE member SET user_id = NULL; UPDATE session SET auth_method = 'pin', google_confirmed_at = NULL; DELETE FROM app_user"
```
