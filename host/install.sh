#!/bin/sh
set -e

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
HOST_NAME="com.ardia.opencode_host"
EXT_ID="dlfhimgehcfccdfliaofeoamecbcaedm"
INSTALL_DIR="$HOME/.local/share/ardia-side-chat"
HOST_PATH="$INSTALL_DIR/opencode-host.sh"
SUPPORT_DIR="$HOME/Library/Application Support"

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

# Register the host with every Chromium-family browser installed on this machine.
# The extension and host only ever distinguish two groups — "ardia" vs
# "non-ardia" — so the same manifest is installed everywhere; which browsers
# exist is purely an installer-level, per-machine discovery. To support another
# Chromium fork, add its "AppName|SupportDirRelativePath" entry below.
CANDIDATE_FILE="$(mktemp)"
trap 'rm -f "$CANDIDATE_FILE"' EXIT INT TERM
cat > "$CANDIDATE_FILE" <<'EOF'
Google Chrome.app|Google/Chrome
Google Chrome Beta.app|Google/Chrome Beta
Google Chrome Canary.app|Google/Chrome Canary
Chromium.app|Chromium
Ardia.app|Chromium
Brave Browser.app|BraveSoftware/Brave-Browser
Brave Browser Beta.app|BraveSoftware/Brave-Browser-Beta
Brave Browser Nightly.app|BraveSoftware/Brave-Browser-Nightly
Microsoft Edge.app|Microsoft Edge
Microsoft Edge Beta.app|Microsoft Edge Beta
Microsoft Edge Dev.app|Microsoft Edge Dev
Vivaldi.app|Vivaldi
EOF

INSTALLED=""
while IFS='|' read -r APP_NAME SUPPORT_REL; do
  [ -n "$APP_NAME" ] || continue
  for APP_DIR in "/Applications" "$HOME/Applications"; do
    [ -d "$APP_DIR/$APP_NAME" ] || continue
    TARGET_DIR="$SUPPORT_DIR/$SUPPORT_REL/NativeMessagingHosts"
    case "$INSTALLED" in
      *"|$TARGET_DIR|"*) continue ;;
    esac
    INSTALLED="$INSTALLED|$TARGET_DIR|"
    mkdir -p "$TARGET_DIR"
    printf '%s\n' "$MANIFEST_JSON" > "$TARGET_DIR/$HOST_NAME.json"
    echo "Installed: $TARGET_DIR/$HOST_NAME.json (for $APP_NAME)"
  done
done < "$CANDIDATE_FILE"

if [ -z "$INSTALLED" ]; then
  # No known Chromium-family browser found — fall back to the standard
  # Chromium/Chrome locations so a later-installed browser still works.
  for DIR in \
    "$SUPPORT_DIR/Chromium/NativeMessagingHosts" \
    "$SUPPORT_DIR/Google/Chrome/NativeMessagingHosts"
  do
    mkdir -p "$DIR"
    printf '%s\n' "$MANIFEST_JSON" > "$DIR/$HOST_NAME.json"
    echo "Installed (fallback): $DIR/$HOST_NAME.json"
  done
fi

echo "Installed host binary in: $INSTALL_DIR"
echo "Done! Extension ID: $EXT_ID"
