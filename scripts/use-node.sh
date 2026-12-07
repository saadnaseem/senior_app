# Sourced by scripts that run Vite or Wrangler: both need Node 22.12+ (see .nvmrc).
# If the current node is older and nvm is installed, switch to an already-installed
# Node 22. Never installs anything.
node_ok() { node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)' 2>/dev/null; }
if ! node_ok; then
  if [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
    # npm sets npm_config_prefix for its child processes, and nvm refuses to run with it.
    unset npm_config_prefix
    # shellcheck disable=SC1091
    . "${NVM_DIR:-$HOME/.nvm}/nvm.sh" --no-use
    nvm use --silent >/dev/null 2>&1 || true
  fi
  if ! node_ok; then
    echo "This project needs Node 22.12 or newer (you have $(node -v)). Run: nvm install 22 && nvm use" >&2
    exit 1
  fi
fi
