# Changelog

## [0.1.0] - 2026-12-04

### Added
- **Core Side Panel & Native Messaging:** Chrome MV3 `chrome.sidePanel` UI connected to OpenCode via `com.ardia.opencode_host` (`opencode run --format json --thinking`).
- **Dynamic Models & Effort:** Searchable model selector via `opencode api model.list` with a dedicated per-model reasoning effort picker.
- **Tab Context & Selection:** Live active-tab context pill, `@` mentions for open tabs, and a Shadow DOM floating **Ask** button on webpage text selection.
- **Activity & Context Meter:** Collapsible `"Worked for Xs · N steps ▸"` activity drawer showing readable commands/thinking, plus a circular context window meter with click popup.
- **Full-Page Workspace:** 3-column full-page view (`fullpage.html`) with searchable chat history, rename/delete (`⋯`), Settings modal, and a References inspector (Tabs & Links, Media & Files, Tool Activity).
- **Rich UX:** Markdown rendering with icon copy buttons, clipboard image paste (`Cmd+V`), unlimited chat storage with 10MB attachment cap, System/Light/Dark themes with frosted glass styling, and background completion notifications.
