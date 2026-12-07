#!/bin/sh
set -e

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
HOST_NAME="com.ardia.opencode_host"
EXT_ID="dlfhimgehcfccdfliaofeoamecbcaedm"
INSTALL_DIR="$HOME/.local/share/ardia-side-chat"
HOST_PATH="$INSTALL_DIR/opencode-host.sh"

mkdir -p "$INSTALL_DIR"
cp "$SCRIPT_DIR/opencode-host.sh" "$INSTALL_DIR/opencode-host.sh"
cp "$SCRIPT_DIR/opencode-host.mjs" "$INSTALL_DIR/opencode-host.mjs"
cp "$SCRIPT_DIR/site-block.mjs" "$INSTALL_DIR/site-block.mjs"
cp "$SCRIPT_DIR/ardia-guard.mjs" "$INSTALL_DIR/ardia-guard.mjs"
chmod +x "$INSTALL_DIR/opencode-host.sh" "$INSTALL_DIR/opencode-host.mjs" "$INSTALL_DIR/ardia-guard.mjs"

MANIFEST_JSON=$(cat <<EOF
{
  "name": "$HOST_NAME",
  "description": "Ardia Side Chat Native Messaging Host for OpenCode",
  "path": "$HOST_PATH",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://$EXT_ID/"
  ]
}
EOF
)

for DIR in \
  "$HOME/Library/Application Support/Chromium/NativeMessagingHosts" \
  "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
do
  mkdir -p "$DIR"
  printf '%s\n' "$MANIFEST_JSON" > "$DIR/$HOST_NAME.json"
  echo "Installed: $DIR/$HOST_NAME.json"
done

echo "Installed host binary in: $INSTALL_DIR"
echo "Done! Extension ID: $EXT_ID"

