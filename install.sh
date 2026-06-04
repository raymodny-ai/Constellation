#!/usr/bin/env bash
#
# install.sh — non-Docker install for Constellation.
#
#   1. Sanity-checks Node 20+, pnpm, and Docker (optional).
#   2. Copies a default `.env.secrets` and 0600's it.
#   3. Runs `pnpm install`, `pnpm build`, and prints a one-shot
#      `auth/setup` curl so the operator can grab the initial token.
#
# This script is idempotent: re-running it is safe, but it will
# refuse to overwrite an existing `.env.secrets` with content.

set -euo pipefail

PORT="${CONSTELLATION_PORT:-8521}"
DATA_DIR="${CONSTELLATION_DATA_DIR:-$PWD/data}"
SECRETS_FILE="${SECRETS_FILE:-$PWD/.env.secrets}"

say() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[warn]\033[0m %s\n' "$*" >&2; }
fail() { printf '\033[1;31m[fatal]\033[0m %s\n' "$*" >&2; exit 1; }

# --- 1. prerequisites --------------------------------------------------
command -v node >/dev/null 2>&1 || fail "node not found. Install Node 20+ first."
node_major=$(node -p 'process.versions.node.split(".")[0]')
if [ "$node_major" -lt 20 ]; then
  fail "Node $node_major detected — Constellation needs Node 20+."
fi
say "Node $(node -v) OK"

if ! command -v pnpm >/dev/null 2>&1; then
  warn "pnpm not found; falling back to npm (workspace hoisting may break)."
  PM="npm"
else
  PM="pnpm"
  say "pnpm $(pnpm -v) OK"
fi

if command -v docker >/dev/null 2>&1; then
  say "Docker $(docker --version | awk '{print $3}' | tr -d ,) detected — install.sh will still set up a bare-metal install"
fi

# --- 2. directories + secrets -----------------------------------------
mkdir -p "$DATA_DIR/audit" "$DATA_DIR/logs" "$DATA_DIR/module-cache"

if [ ! -f "$SECRETS_FILE" ]; then
  if [ -f .env.secrets.example ]; then
    cp .env.secrets.example "$SECRETS_FILE"
    chmod 600 "$SECRETS_FILE"
    say "Created $SECRETS_FILE (mode 600) from .env.secrets.example"
  else
    # No example to copy — drop a clearly-empty template.
    cat > "$SECRETS_FILE" <<'EOF'
# Constellation secrets. Format: KEY=value
# Add one line per API key. Rotations replace the file in place.
EOF
    chmod 600 "$SECRETS_FILE"
    warn "No .env.secrets.example found — created empty $SECRETS_FILE"
  fi
else
  say "$SECRETS_FILE already exists — leaving it alone"
  chmod 600 "$SECRETS_FILE" 2>/dev/null || true
fi

# --- 3. install + build -----------------------------------------------
say "Installing dependencies via $PM (this can take a minute)…"
$PM install --silent

say "Building production bundle…"
$PM run build

# --- 4. print next steps ----------------------------------------------
cat <<EOF

\033[1;32m✔ Install complete.\033[0m

Next steps:

  1. Edit \033[1m$SECRETS_FILE\033[0m and add your API keys.
  2. Start the server:
       \033[1mPORT=$PORT $PM start\033[0m
  3. From another terminal, mint the initial token:
       \033[1mcurl -s -X POST http://localhost:$PORT/api/v1/auth/setup\033[0m
  4. Open \033[1mhttp://localhost:$PORT\033[0m and paste the token.

Optional systemd unit: see \033[1mdeploy/constellation.service\033[0m.

EOF
