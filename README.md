# Ardia Chat

An Aside-inspired AI side panel Chrome extension for the **Ardia** browser, built with **React + TypeScript + Vite** and powered by **OpenCode** via a zero-port Chrome Native Messaging Host and `ardia browse`.

## Features

- **Native Side Panel (`chrome.sidePanel`):** Persistent right-hand chat drawer with System / Light / Dark themes, frosted glass styling, and a unified `#4285f4` design system.
- **OpenCode Native Messaging Host:** Spawns `opencode run --format json` directly with no open localhost ports, syncing persistent sessions with OpenCode Desktop/TUI.
- **Dynamic Model & Effort Picker:** Searchable model list powered by `opencode api model.list`, with dedicated per-model reasoning effort controls and separate **Default Model (Chat)** vs. **Default Model (Text Selection UI)** settings.
- **Screen Capture & Annotations:** Freeze the active tab, drag to select any region (8 resize handles), annotate with Pen (`P`), Arrow (`A`), Line (`L`), Rect (`R`), Circle (`C`), 4 colors, Undo (`Cmd+Z`), and attach directly to chat (`capture-1`, `capture-2`, ...) with click-to-preview full-viewport lightbox.
- **Text Selection Quick Prompt UI:** Highlight text on any webpage for a compact floating icon → ephemeral multi-turn inline mini-chat with **Add to chat**, customizable Quick Prompts, and **Continue in Ardia Chat** persistent handoff.
- **`/` Slash Quick Prompts & `@` Tab Mentions:** Type `/` in an empty composer to trigger drag-reorderable Quick Prompts, or `@` to attach any open Ardia tab as context.
- **Collapsible Activity & Context Meter:** Live `"Working · Xs"` timer collapsing into `"Worked for Xs · N steps ▸"` with readable tool commands/thinking, plus a circular context window meter (`used / total tokens`).
- **Full-Page Workspace (`⤢`):** 3-column desktop view with searchable chat history (rename/delete + Delete All Conversations), wide chat canvas, and a References inspector (Tabs & Links, Media & Files, Tool Activity).

## Setup (macOS)

1. **Enable Ardia CLI** *(optional, for tab control)*:
   - In Ardia: **Settings → Plugins → Command Line** → Enable.
2. **Install dependencies & build the extension:**
   ```bash
   npm install
   npm run build
   ```
3. **Install the Native Messaging Host:**
   ```bash
   sh host/install.sh
   ```
4. **Load the Extension in Ardia:**
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - Click **Load unpacked** and select **`dist/`**
   - Click the **Ardia Chat** icon (or set a shortcut in Ardia Settings)

## Project Structure

```text
ardia-side-chat/
├── public/
│   ├── manifest.json            # MV3 manifest (sidePanel, nativeMessaging, <all_urls>)
│   ├── icon.svg / icon.png      # Brand icon assets
│   └── theme-init.js            # Synchronous theme loader
├── src/
│   ├── shared/                  # Types, constants, markdown renderer, smooth streamer, design-system.css
│   ├── components/              # Shared React UI (SettingsModal, ModelEffortPicker, ChatMessages, ImageLightbox, Icons)
│   ├── sidepanel/               # SidePanel React entry
│   ├── fullpage/                # Full-Page 3-column workspace React entry
│   ├── background/              # MV3 service worker (capture, lightbox, inline OpenCode runner, handoff)
│   └── content/                 # Shadow DOM text-selection popover, capture overlay, image lightbox
├── host/
│   ├── opencode-host.mjs        # Chrome Native Messaging host (Node.js)
│   ├── opencode-host.sh         # Stable Node launcher wrapper
│   └── install.sh               # Registers host manifest for Chromium & Chrome
├── vite.config.ts               # Main extension build -> dist/
└── vite.content.config.ts       # Self-contained IIFE content.js build -> dist/content.js
```
