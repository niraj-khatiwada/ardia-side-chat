# Changelog

## [0.3.0] - 2026-12-09

### Added
- **Dual-Browser Support (ardia / non-ardia groups):** The extension now loads in any Chromium browser, not just Ardia. Browsers resolve into exactly two groups — `ardia` (full live-tab control via the `ardia browse` CLI) and `non-ardia` (any other Chromium browser; CLI features unsupported there) — with no per-browser code paths. Detection is dynamic and safe-defaulting to non-ardia: Settings override (`Browser Mode: Auto/Ardia/Non-Ardia`) → extension hint (`ardia://` tab / UA token) → native-host parent-process confirmation reported back on `ping`. In the non-ardia group the agent is instructed not to use `ardia` commands, the CLI guard shim/session cleanup never engages, and Settings shows a neutral "Live tab control: Ardia only" status instead of an error.
- **Page-Context Capture (non-ardia):** In non-Ardia browsers the extension captures readable page text (capped) and links from the active/`@` tabs at send time — via the content script with a `scripting.executeScript` fallback — and the host injects it into the prompt so the agent can read logged-in pages without the ardia CLI. Blocked sites are refused in-page as well. The ardia group is unchanged: it never captures content and the host ignores it there.
- **Dynamic Native-Host Registration:** `host/install.sh` now scans for installed Chromium-family browsers and registers the host with each one's `NativeMessagingHosts` folder (with a Chromium/Chrome fallback), instead of hard-coding two locations.

### Changed
- **Renamed to Chat:** Extension display name, titles, placeholders, notifications, and tooltips now say "Chat" (internal identifiers — extension key/ID, native-host name, workspace paths — are unchanged so existing installs keep working).
- **Full-Page Tab Context:** Full-Page sends now attach the active tab (title/URL, plus captured content in the non-ardia group) like the side panel, reusing it on regenerate/edit; Settings status pills are shown in Full-Page.
- **Page-Context Refinements:** Captured content is sent once per tab per chat (follow-ups reuse the session context instead of re-paying the token cost every turn), extraction prefers `<main>`/`<article>` block text with nav/header/footer/aside/form noise filtered out, and over-cap pages truncate head+tail with an omission marker instead of losing their endings.
- **New Logo:** Replaced the generic sparkle with a transparent "Bubble Spark" mark — blue gradient chat bubble with a white spark — shipped as SVG plus 16/32/48/128 PNG icons declared in the manifest for crisp toolbar rendering.
- **README Rewrite:** Docs now describe both browser groups (capability table, dynamic detection, per-group setup/limitations) instead of Ardia-only setup.
- **Settings Status Pill Fix:** Replaced the two always-visible readiness pills with a single "CLI is not available" pill shown only when a relevant CLI is missing (red when chat-affecting, neutral in non-Ardia browsers), and fixed the Settings header layout in Full-Page (missing flex rules made the close button wrap below the pills).
- **Panel Close Button:** Added a ✕ button at the end of the side-panel header (normal and blocked-site views) that closes the panel via `chrome.sidePanel.close({windowId})`, with tabId and legacy global-disable fallbacks for older Chromium forks.

## [0.2.2] - 2026-12-07

### Added
- **Blocked Websites Filter (`*.google.com`, wildcards, globs):** Added a **Blocked Sites** tab in Settings supporting exact sites, subdomain wildcards (`*.google.com`), TLD wildcards (`*.google.*`), and general globs (`*bank*`). Completely disables AI Side Chat (replacing it with a shield lock screen), Text Selection AI, Screen Capture, `@` tab mentions, and background prompts, and installs an `ardia-guard.mjs` CLI shim + live tool abort in `opencode-host.mjs` so OpenCode cannot access or list blocked websites.
- **Keyboard Shortcuts Tab & Conversation Switcher Navigation:** Added a **Shortcuts** tab in Settings with a link to Ardia/Extension Shortcut Settings (`chrome://extensions/shortcuts`), customizable shortcuts (**New Chat** `⌘⇧O`, **Open in Full Page** `⌘⇧E`, **Switch Conversation** `⌘J`, **Capture & Annotate Area** `⌘⇧X`), composer reference keycaps, and full keyboard navigation (`↑`/`↓`/`Enter`/`Esc`) for **Recent chats**.
- **Per-Tab Chat Isolation & Concurrent Background Runs:** Isolated SidePanel chats per tab by default (configurable in **Settings → General → Isolate Chat per Tab**) with dedicated Native Messaging ports per run so background chats keep streaming when switching tabs and show a pulsing dot indicator.
- **Full GFM Markdown Rendering (`marked`):** Upgraded markdown rendering across SidePanel, Full-Page, and the inline Text Selection popover with horizontally scrollable tables, task checkboxes, strikethrough, nested lists, code language tags, and strict URL/HTML escaping.
- **Focus Open Tab & Sent Message Copy:** Added live open-tab tracking (`useOpenTabs`) with a Focus (`◎`) button on sent tab pills to switch back to open tabs, plus a **Copy** button on sent user messages and an **Auto-Close Research Tabs** toggle (`AGENT_BROWSER_SESSION` + extension tab cleanup).

## [0.2.1] - 2026-12-05

### Added
- **Regenerate & Edit Previous Prompt:** Added regenerate (`↻`) on assistant replies and inline edit (`✎`) on user messages in both SidePanel and Full-Page chat.
- **Attach All Open Tabs (`@all`) & Keyboard Navigation:** Typing `@` auto-selects the first match (`@all` or first matching tab), supports `↑`/`↓`/`Enter`/`Esc`, and attaches on `Enter` without sending the chat.
- **Sent Tab Badges & Chat Pinning:** Added clickable favicon + title pills above sent user bubbles showing attached tabs, plus **Pin / Unpin** in Full-Page `⋯` options with pinned-first sorting in both Full-Page and SidePanel.
- **Rich Tool Activity & Source Links:** Fixed `opencode-host.mjs` to read real tool inputs (`command`, `url`, `query`, `filePath`, `pattern`) ahead of OpenCode's redundant `state.title`, rendering clickable `webfetch`/`websearch` URLs and source pills in Tool Activity, chat step drawers, and Full-Page **Tabs & Links**.

### Changed
- **Unified Tab Pill UI:** Made active and `@`-mentioned tab pills match as clean single-line favicon + title chips (removing domain subtitles and `@` prefixes) and deduplicated re-selecting the active tab.
- **Cleaner Side Panel Header:** Removed Settings from the Side Panel (accessible from Full-Page chat) and added live `chrome.storage.onChanged` sync between Full-Page and SidePanel.

## [0.2.0] - 2026-12-04

### Added
- **React + TypeScript + Vite Architecture:** Migrated the extension to React 19, TypeScript, and Vite (`dist/` output with IIFE content bundle) with shared components (`SettingsModal`, `ModelEffortPicker`, `ChatMessages`, `ImageLightbox`) so SidePanel and Full-Page stay 100% in sync.
- **Screen Capture & Annotations:** Iris-inspired region capture overlay (`captureOverlay.ts`) triggered from the side panel composer (toggleable brand-blue button): drag to select with 8 resize handles, annotate with **Pen (`P`)**, **Arrow (`A`)**, **Line (`L`)**, **Rect (`R`)**, **Circle (`C`)**, 4 colors, **Undo (`Cmd+Z`)**, and attach directly as `capture-1`, `capture-2`, etc.
- **Full-Viewport Image Lightbox:** Clicking any captured, pasted, or attached image in the composer, chat bubbles, or Full-Page Media panel opens a full-viewport frosted lightbox overlay over the active webpage (with automatic in-panel fallback).
- **Text Selection Quick Prompt UI:** Highlighting text on any webpage shows a compact floating icon at the end of the selection that expands smoothly on hover into an inline multi-turn ephemeral mini-chat (`--archived`), with **Add to chat**, custom Quick Prompts, inline prompt input, and a **Continue in Ardia Chat** button that promotes the conversation into a persistent chat (`--fork`).
- **`/` Slash Quick Prompts:** Typing `/` in an empty composer (SidePanel or Full-Page) opens a keyboard-navigable (`↑`/`↓`/`Enter`/`Esc`) Quick Prompt picker with a dedicated `/<Title>` row and optional follow-up instructions.
- **Per-Surface Default Model & Effort Settings:** Separate **Default Model (Chat)** and **Default Model (Text Selection UI)** settings with custom searchable model dropdowns and inline per-model Effort selectors.
- **Quick Prompts Manager:** Add, Edit, Delete, and drag-to-reorder (`⋮⋮`) Quick Prompts in **Settings → AI & Prompts**, plus a **Text Selection Quick Prompt UI** toggle under **Settings → General**.
- **Full-Page Danger Action & Error Toasts:** Added a full-width **Delete All Conversations** button in Full-Page **Settings → General**, plus auto-dismissing error toasts for capture/upload warnings.

### Changed
- **Renamed to Ardia Chat** with the new geometric blue brand icon (`icon.svg` / transparent `icon.png`).
- **Unified Design System (`design-system.css`):** Standardized primary brand color (`#4285f4`) across user bubbles, Send buttons, checkboxes, active tabs, and flowing brand-gradient loading glow; added fast smooth text-reveal streaming (`stream.ts`) with a single pulsing blue dot indicator; refined borderless assistant replies and consistent Title Case across Settings.
- **Always-On Auto-Approve:** Removed the unused `--auto` toggle and kept tool execution enabled cleanly for headless `ardia browse` workflows.

## [0.1.0] - 2026-12-04

### Added
- **Core Side Panel & Native Messaging:** Chrome MV3 `chrome.sidePanel` UI connected to OpenCode via `com.ardia.opencode_host` (`opencode run --format json --thinking`).
- **Dynamic Models & Effort:** Searchable model selector via `opencode api model.list` with a dedicated per-model reasoning effort picker.
- **Tab Context & Selection:** Live active-tab context pill, `@` mentions for open tabs, and floating text-selection button.
- **Activity & Context Meter:** Collapsible `"Worked for Xs · N steps ▸"` activity drawer showing readable commands/thinking, plus a circular context window meter with click popup.
- **Full-Page Workspace:** 3-column full-page view (`fullpage.html`) with searchable chat history, rename/delete (`⋯`), Settings modal, and a References inspector (Tabs & Links, Media & Files, Tool Activity).
- **Rich UX:** Markdown rendering with icon copy buttons, clipboard image paste (`Cmd+V`), unlimited chat storage with 10MB attachment cap, System/Light/Dark themes with frosted glass styling, and background completion notifications.
