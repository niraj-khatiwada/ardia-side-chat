#!/bin/sh
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
NODE_BIN="/Users/niraj/.local/share/fnm/node-versions/v22.22.3/installation/bin/node"
if [ ! -x "$NODE_BIN" ]; then
  NODE_BIN="$(command -v node 2>/dev/null || echo /opt/homebrew/bin/node)"
fi
exec "$NODE_BIN" "$SCRIPT_DIR/opencode-host.mjs" 2>>/tmp/ardia-opencode-host.log

