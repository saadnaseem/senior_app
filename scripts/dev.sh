#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/use-node.sh
npx vite build
npx wrangler d1 migrations apply DB --local
exec npx wrangler dev
