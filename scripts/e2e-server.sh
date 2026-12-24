#!/usr/bin/env bash
# Fresh local database and Worker for Playwright (validation.md CK-12 to CK-15).
# `e2e-server.sh clock` starts the second server, with its own database and a clock the tests can
# set (tech-stack §8). Playwright starts it after the first one, whose build it serves.
# `e2e-server.sh google` is the third (018): the same clock, and Google sign-in on, with a stand-in
# for Google that tests/e2e/google.spec.ts runs on this computer.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/use-node.sh
if [ "${1:-}" = "clock" ]; then
  db=.wrangler/e2e-clock
  port="${E2E_CLOCK_PORT:?}"
  vars=(--env-file scripts/e2e.vars --env-file scripts/e2e-clock.vars)
elif [ "${1:-}" = "google" ]; then
  db=.wrangler/e2e-google
  port="${E2E_GOOGLE_PORT:?}"
  vars=(--env-file scripts/e2e.vars --env-file scripts/e2e-clock.vars --env-file scripts/e2e-google.vars
    --var "E2E_GOOGLE:http://localhost:${E2E_FAKE_GOOGLE_PORT:?}")
else
  db=.wrangler/e2e
  port="${E2E_PORT:-8788}"
  vars=(--env-file scripts/e2e.vars)
  npx vite build >/dev/null
fi
rm -rf "$db"
# --env test: the only setup with the assistants' OAuth store bound (014). All of it is local.
npx wrangler d1 migrations apply DB --local --env test --persist-to "$db" >/dev/null
exec npx wrangler dev --env test --port "$port" --persist-to "$db" "${vars[@]}" --show-interactive-dev-session=false
