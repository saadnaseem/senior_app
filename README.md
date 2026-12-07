# Care chart

A shared, live daily care checklist for one person, used by family and a caretaker on their phones.
Built spec-first: see `sdd/` for the mission, tech stack, roadmap and each feature's spec.

**Status:** feature 001 (care circle: setup, invite link, join with PIN and name, members) is built.
The daily checklist (feature 003) is next on the roadmap.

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

## Deploying (not done yet)

Needs a Cloudflare account: create the D1 database (`wrangler d1 create dads-care-chart`), put its id in
`wrangler.jsonc`, set `SETUP_CODE` and `SESSION_SECRET` with `wrangler secret put`, then `npm run deploy`.

### Alerts (optional, but they are the point)

- **Phone alerts:** run `node scripts/vapid.mjs` once and set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`
  and `VAPID_SUBJECT` (`mailto:` your address) with `wrangler secret put`. Keep the private key secret;
  changing the keys signs everyone's phones out of alerts.
- **Telegram:** create a bot with @BotFather, set `TELEGRAM_BOT_TOKEN`, add the bot to the family group,
  send a message there, then an admin opens **Family → Alerts → Find my group**.
- The reminder sweep runs every minute from the cron trigger in `wrangler.jsonc`. Locally, trigger it
  with `curl "http://localhost:8787/cdn-cgi/handler/scheduled"` while running `wrangler dev --test-scheduled`.
- iPhone: alerts work only after **Share → Add to Home Screen** and opening the app from there.
