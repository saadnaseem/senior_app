#!/usr/bin/env bash
# Fresh local database and Worker for Playwright (validation.md CK-12 to CK-15).
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/use-node.sh
rm -rf .wrangler/e2e
npx vite build >/dev/null
# --env test: the only setup with the assistants' OAuth store bound (014). All of it is local.
npx wrangler d1 migrations apply DB --local --env test --persist-to .wrangler/e2e >/dev/null
exec npx wrangler dev --env test --port "${E2E_PORT:-8788}" --persist-to .wrangler/e2e \
  --env-file scripts/e2e.vars --show-interactive-dev-session=false
