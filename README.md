# Chat

An Aside-inspired AI side panel Chrome extension for Chromium browsers, built with **React + TypeScript + Vite** and powered by **OpenCode** via a zero-port Chrome Native Messaging Host.

Chat runs in any Chromium browser, but browsers resolve into exactly two groups — there is no per-browser code anywhere:

- **`ardia`** — the Ardia browser. Full feature set, including live control of your open, logged-in tabs through the `ardia browse` CLI (read, snapshot, click, type, background research tabs).
- **`non-ardia`** — any other Chromium browser. Chat, selection prompts, capture, and settings all work; the agent reads pages from content the extension captures from the page itself. Live `ardia browse` control is Ardia-only and intentionally unsupported here (never instructed, never error-warned).

## Browser Groups

| Capability | ardia | non-ardia |
| --- | --- | --- |
| Side panel, full-page workspace, settings, model/effort picker | ✅ | ✅ |
| Text-selection quick prompts + Continue in Chat | ✅ | ✅ |
| Screen capture & annotate, image lightbox | ✅ | ✅ |
| `/` quick prompts, file attachments, blocked-sites filter | ✅ | ✅ |
| Active-tab / `@`-tab context (title + URL) | ✅ | ✅ |
| Readable page content attached automatically | via `ardia browse` | ✅ captured in-page |
| Live tab control (click/type/navigate/logged-in browsing) | ✅ via `ardia browse` | ❌ Ardia only |
| Auto-close of background research tabs, CLI guard shim | ✅ | ❌ Ardia only |

**Detection is dynamic and binary.** Settings → General → Browser Mode (`Auto` by default) can force a group. In Auto, the extension sends an Ardia-only hint (an `ardia://` tab or UA token) and the native host confirms the group from its parent process — the browser that spawned it — reported back on `ping`. Anything inconclusive defaults to the safe `non-ardia` group, so Ardia CLI instructions are never injected into another browser by accident. One build (`dist/`) loads everywhere; only runtime behavior differs.

## Features

- **Native Side Panel (`chrome.sidePanel`):** Persistent right-hand chat drawer with System / Light / Dark themes, frosted glass styling, and a unified `#4285f4` design system.
- **OpenCode Native Messaging Host:** Spawns `opencode run --format json` directly with no open localhost ports, syncing persistent sessions with OpenCode Desktop/TUI.
- **Dynamic Model & Effort Picker:** Searchable model list powered by `opencode api model.list`, with dedicated per-model reasoning effort controls and separate **Default Model (Chat)** vs. **Default Model (Text Selection UI)** settings.
- **Screen Capture & Annotations:** Freeze the active tab, drag to select any region (8 resize handles), annotate with Pen (`P`), Arrow (`A`), Line (`L`), Rect (`R`), Circle (`C`), 4 colors, Undo (`Cmd+Z`), and attach directly to chat (`capture-1`, `capture-2`, ...) with click-to-preview full-viewport lightbox.
- **Text Selection Quick Prompt UI:** Highlight text on any webpage for a compact floating icon → ephemeral multi-turn inline mini-chat with **Add to chat**, customizable Quick Prompts, and **Continue in Chat** persistent handoff.
- **`/` Slash Quick Prompts & `@` Tab Mentions:** Type `/` in an empty composer to trigger drag-reorderable Quick Prompts, or `@` to attach any open tab as context. In non-Ardia browsers, readable page content (and links) of the active/`@` tabs is captured from the page itself and attached automatically — once per tab per chat, so follow-ups don't re-pay the token cost.
- **Collapsible Activity & Context Meter:** Live `"Working · Xs"` timer collapsing into `"Worked for Xs · N steps ▸"` with readable tool commands/thinking, plus a circular context window meter (`used / total tokens`).
- **Full-Page Workspace (`⤢`):** 3-column desktop view with searchable chat history (rename/delete/pin + Delete All Conversations), wide chat canvas, and a References inspector (Tabs & Links, Media & Files, Tool Activity).
- **Blocked Sites Filter:** Per-site rules (exact, wildcard, glob) that fully disable AI features on matching pages — enforced in the extension UI, the content scripts, and the native host (plus the `ardia-guard.mjs` CLI shim in the ardia group).

## Setup (macOS)

**Prerequisites:** Node.js, the [OpenCode CLI](https://opencode.ai) (`~/.opencode/bin/opencode`), and a Chromium browser.

1. **Install dependencies & build the extension:**
   ```bash
   npm install
   npm run build
   ```
2. **Install the Native Messaging Host:**
   ```bash
   sh host/install.sh
   ```
   This copies the host to `~/.local/share/ardia-side-chat` and registers it with **every Chromium-family browser found installed** on the machine (each browser's standard `NativeMessagingHosts` folder), so the same build works wherever you load it. Re-run after pulling host changes.
3. **Load the extension:**
   - Open your browser's extensions page (e.g. `chrome://extensions` in Chromium-based browsers)
   - Enable **Developer mode**
   - Click **Load unpacked** and select **`dist/`**
   - Click the **Chat** icon (or set a shortcut in your browser's extension-shortcuts settings)
4. **Ardia group only — enable the Ardia CLI** *(optional, for live tab control)*:
   - In Ardia: **Settings → Plugins → Command Line** → Enable.
   - Skip this in any other browser: the ardia CLI only drives Ardia, and non-Ardia browsers simply don't use it.

After loading, Chat works immediately for chat/selection/capture in any browser; in Ardia, browser-control features light up once the CLI is present (check the status pills in Settings).

## Notes & Limitations

- **Non-Ardia = read-only page access.** The agent can read logged-in pages via captured content, but cannot click/type/navigate them — that interaction exists only in the ardia group via `ardia browse`.
- **History/settings are per-browser.** Each browser profile has its own extension storage; chats don't sync between browsers (OpenCode sessions themselves are shared through the host/OpenCode CLI).
- **After updating the extension**, reload it on the extensions page. Pages opened before the update keep the old content script until refreshed — page-context capture has a `scripting` fallback for exactly that case.
- **Two browsers at once is fine:** each spawns its own host process; just expect separate chat histories per browser.

## Development

```bash
npm run dev          # watch builds (main + content bundles)
npm run build        # typecheck + production build -> dist/
npm run typecheck
```

See [CHANGELOG.md](CHANGELOG.md) for release history.

## Project Structure

```text
ardia-chat/
├── public/
│   ├── manifest.json            # MV3 manifest (sidePanel, scripting, nativeMessaging, <all_urls>)
│   ├── icon.svg / icon.png      # Brand icon assets
│   └── theme-init.js            # Synchronous theme loader
├── src/
│   ├── shared/                  # Types, constants, browser-group resolution, page-context extraction,
│   │                            # markdown renderer, smooth streamer, design-system.css
│   ├── components/              # Shared React UI (SettingsModal, ModelEffortPicker, ChatMessages, ImageLightbox, Icons)
│   ├── sidepanel/               # SidePanel React entry
│   ├── fullpage/                # Full-Page 3-column workspace React entry
│   ├── background/              # MV3 service worker (capture, lightbox, inline OpenCode runner, handoff)
│   └── content/                 # Shadow DOM text-selection popover, capture overlay, page-context handler, image lightbox
├── host/
│   ├── opencode-host.mjs        # Native Messaging host (Node.js); ardia/non-ardia group gating
│   ├── opencode-host.sh         # Stable Node launcher wrapper
│   ├── ardia-guard.mjs          # Blocked-site guard shim for the ardia CLI (ardia group only)
│   ├── site-block.mjs           # Shared blocked-site matching for host + guard
│   └── install.sh               # Registers host with every Chromium-family browser found installed
├── vite.config.ts               # Main extension build -> dist/
└── vite.content.config.ts       # Self-contained IIFE content.js build -> dist/content.js
```
