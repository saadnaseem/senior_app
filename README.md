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
