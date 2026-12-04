# Ardia Side Chat

An Aside-inspired AI side panel Chrome extension for the **Ardia** browser, powered by **OpenCode** via a zero-port Chrome Native Messaging Host and `ardia browse`.

## Features

- **Native Side Panel (`chrome.sidePanel`):** Persistent right-hand chat drawer with System / Light / Dark themes and frosted glass styling.
- **OpenCode Native Messaging Host:** Spawns `opencode run --format json --thinking` directly with no open localhost ports, syncing sessions with OpenCode Desktop/TUI.
- **Dynamic Model & Effort Picker:** Searchable model list powered by `opencode api model.list`, with a dedicated reasoning-effort picker (`Auto`, `Low`, `Medium`, `High`, `Max`, etc.) dynamically matched to each model's supported variants.
- **Live Tab Context & `@` Mentions:** Automatically attaches the active tab (favicon, title, URL), supports `@` mentioning any open tab, and includes a floating **Ask** button when highlighting text on any webpage.
- **Collapsible Activity Summary:** Live `"Working · Xs"` timer that collapses tool calls, commands, and thinking steps into `"Worked for Xs · N steps ▸"`.
- **Context Window Meter:** Circular progress ring showing exact `used / total tokens` from OpenCode's `step_finish` events and model context limits.
- **Full-Page Workspace (`⤢`):** 3-column desktop view with searchable chat history (rename/delete), wide chat canvas, and a References inspector (Tabs & Links, Media & Files, Tool Activity).
- **Clipboard & Attachments:** Paste screenshots (`Cmd+V`) or attach files up to 10MB, plus background macOS completion notifications.

## Setup (macOS)

1. **Enable Ardia CLI** *(optional, for tab control)*:
   - In Ardia: **Settings → Plugins → Command Line** → Enable.
2. **Install the Native Messaging Host:**
   ```bash
   sh host/install.sh
   ```
3. **Load the Extension in Ardia:**
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - Click **Load unpacked** and select this folder
   - Click the **Ardia Side Chat** icon (or set a shortcut in Ardia Settings)

## Project Structure

```text
ardia-side-chat/
├── manifest.json          # MV3 manifest (sidePanel, nativeMessaging, content_scripts)
├── background.js          # Side panel behavior, full-page launcher, selection bridge
├── content.js             # Shadow DOM floating "Ask" button on text selection
├── sidepanel.html/css/js  # Aside-inspired side panel UI
├── fullpage.html/css/js   # 3-column full-page workspace & references inspector
├── theme-init.js          # Synchronous theme loader to prevent flash
├── AGENTS.md              # Default OpenCode instructions for ardia browse
└── host/
    ├── opencode-host.mjs  # Chrome Native Messaging host (Node.js)
    ├── opencode-host.sh   # Stable Node launcher wrapper
    └── install.sh         # Registers host manifest for Chromium & Chrome
```
