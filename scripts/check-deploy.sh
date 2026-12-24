#!/usr/bin/env bash
# Before a deploy to Dad's app: the code must be committed and on GitHub, so what is live can never
# be lost with a laptop (IMP-279). Prints the database's Time Travel bookmark, the way back if a
# migration goes wrong (IMP-243; steps in sdd/product/tech-stack.md, "Backup and restore").
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/use-node.sh

if [ -n "$(git status --porcelain)" ]; then
  echo "Not deployed: there are uncommitted changes. Commit them first." >&2
  git status --short >&2
  exit 1
fi
git fetch --quiet origin
if [ -z "$(git branch --remotes --contains HEAD)" ]; then
  echo "Not deployed: commit $(git rev-parse --short HEAD) is not on GitHub. Push it first." >&2
  exit 1
fi
[ "${1:-}" = "--git-only" ] && exit 0
echo "Database bookmark before this deploy (keep it until the deploy is checked):"
npx wrangler d1 time-travel info DB
