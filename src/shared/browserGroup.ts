import type { BrowserGroup, BrowserModePreference } from "./types";

/**
 * Binary browser grouping: "ardia" vs "non-ardia" (any other Chromium browser).
 * There are deliberately no per-browser branches anywhere else in the codebase —
 * non-ardia browsers all share the same code paths and simply don't get the
 * Ardia-CLI-backed features.
 */

export function normalizeBrowserGroup(value: unknown): BrowserGroup | null {
  return value === "ardia" || value === "non-ardia" ? value : null;
}

export function isArdiaGroup(group: BrowserGroup | null | undefined): boolean {
  return group === "ardia";
}

/** Synchronous Ardia-only signal from the user agent, if present. */
export function hasArdiaUserAgentSignal(): boolean {
  try {
    return /ardia/i.test(navigator.userAgent || "");
  } catch {
    return false;
  }
}

/**
 * Resolve the extension's browser-group hint.
 * - Explicit user preference ("ardia" / "non-ardia") always wins.
 * - "auto": Ardia-only signals (UA token, an ardia:// tab) => "ardia".
 * - Anything inconclusive defaults to the safe "non-ardia" group, so Ardia CLI
 *   instructions are never injected into another browser by accident.
 * The native host independently confirms the group (parent process) on ping.
 */
export async function resolveBrowserGroupHint(
  preference?: BrowserModePreference | null
): Promise<BrowserGroup> {
  if (preference === "ardia" || preference === "non-ardia") return preference;
  if (hasArdiaUserAgentSignal()) return "ardia";
  try {
    const tabs = await chrome.tabs.query({});
    if (
      tabs.some(
        (t) => typeof t.url === "string" && t.url.trim().toLowerCase().startsWith("ardia://")
      )
    ) {
      return "ardia";
    }
  } catch {
    // Tabs API unavailable (e.g. extension page without permission yet) — fall through.
  }
  return "non-ardia";
}
