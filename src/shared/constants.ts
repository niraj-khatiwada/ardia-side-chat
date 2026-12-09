import { DEFAULT_SHORTCUTS } from "./shortcuts";
import { normalizeBlockedWebsites } from "./siteBlock";
import type { AppSettings, BrowserModePreference, QuickPrompt, ThemeMode } from "./types";

export const HOST_NAME = "com.ardia.opencode_host";

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  defaultModel: "",
  defaultEffort: "",
  selectionModel: "",
  selectionEffort: "",
  agent: "",
  cwd: "~/ardia-side-chat",
  autoApprove: true,
  includeTabByDefault: true,
  textSelectionPopup: true,
  notifyWhenDone: true,
  autoCloseBrowseTabs: true,
  isolateChatPerTab: true,
  browserMode: "auto",
  shortcuts: { ...DEFAULT_SHORTCUTS },
  blockedWebsites: [],
};

export function mergeAppSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const browserMode: BrowserModePreference =
    raw?.browserMode === "ardia" || raw?.browserMode === "non-ardia" || raw?.browserMode === "auto"
      ? raw.browserMode
      : "auto";
  return {
    ...DEFAULT_SETTINGS,
    ...(raw || {}),
    browserMode,
    shortcuts: {
      ...DEFAULT_SHORTCUTS,
      ...(raw?.shortcuts || {}),
    },
    blockedWebsites: normalizeBlockedWebsites(raw?.blockedWebsites),
  };
}

export const DEFAULT_QUICK_PROMPTS: QuickPrompt[] = [
  { id: "summarize", label: "Summarize", prompt: "Summarize this concisely in a few bullet points." },
  { id: "translate", label: "Translate", prompt: "Translate this into clear, natural English." },
  { id: "explain", label: "Explain", prompt: "Explain this clearly and simply." },
];

export function migrateDefaultQuickPrompts(list: QuickPrompt[]): QuickPrompt[] {
  const oldToNew: Record<string, string> = {
    "Summarize the selected text concisely in a few bullet points.": "Summarize this concisely in a few bullet points.",
    "Translate the selected text into clear, natural English.": "Translate this into clear, natural English.",
    "Explain the selected text clearly and simply.": "Explain this clearly and simply.",
  };
  return list.map((qp) => (oldToNew[qp.prompt] ? { ...qp, prompt: oldToNew[qp.prompt] } : qp));
}

export function formatModelName(fullId: string | null | undefined): string {
  if (!fullId) return "Default";
  const last = fullId.split("/").pop() || fullId;
  return last
    .replace(/^claude-/, "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function applyTheme(theme: ThemeMode): void {
  try {
    if (theme === "light" || theme === "dark") {
      localStorage.setItem("ardia-theme", theme);
    } else {
      localStorage.removeItem("ardia-theme");
    }
  } catch {}
  if (theme === "light" || theme === "dark") {
    document.documentElement.setAttribute("data-theme", theme);
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}
