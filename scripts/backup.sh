#!/usr/bin/env bash
# Saves a dated copy of Dad's database outside the repo (IMP-243). Health data: never commit it,
# never put it in a shared folder.
#   npm run backup            Dad's app
#   npm run backup -- test    the test app
# SENIORAPP_BACKUP_DIR changes the folder (default ~/seniorapp-backups).
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/use-node.sh

case "${1:-}" in
  '') name=dads-care-chart; env=() ;;
  test) name=seniorapp-test; env=(--env test) ;;
  *) echo "Usage: npm run backup [-- test]" >&2; exit 2 ;;
esac
dir="${SENIORAPP_BACKUP_DIR:-$HOME/seniorapp-backups}"
umask 077
mkdir -p "$dir"
dir="$(cd "$dir" && pwd -P)"
case "$dir/" in
  "$(pwd -P)"/*) echo "Not saved: $dir is inside the repo. Choose a folder outside it." >&2; exit 1 ;;
esac
file="$dir/$name-$(date +%Y-%m-%d-%H%M%S).sql"
npx wrangler d1 export DB --remote ${env[@]+"${env[@]}"} --output "$file"
if ! grep -q 'CREATE TABLE' "$file"; then
  echo "The backup looks empty: $file" >&2
  exit 1
fi
echo "Saved $file ($(wc -c <"$file" | tr -d ' ') bytes)"
