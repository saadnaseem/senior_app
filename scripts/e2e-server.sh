#!/usr/bin/env bash
# Fresh local database and Worker for Playwright (validation.md CK-12 to CK-15).
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/use-node.sh
rm -rf .wrangler/e2e
npx vite build >/dev/null
npx wrangler d1 migrations apply DB --local --persist-to .wrangler/e2e >/dev/null
exec npx wrangler dev --port "${E2E_PORT:-8788}" --persist-to .wrangler/e2e \
  --env-file scripts/e2e.vars --show-interactive-dev-session=false
