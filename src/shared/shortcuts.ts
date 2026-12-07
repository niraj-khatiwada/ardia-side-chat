export type ShortcutAction = "newChat" | "openFullPage" | "switchConversation" | "capture";

export type ShortcutMap = Record<ShortcutAction, string>;

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  newChat: "Meta+Shift+O",
  openFullPage: "Meta+Shift+E",
  switchConversation: "Meta+J",
  capture: "Meta+Shift+X",
};

const CODE_KEY_MAP: Record<string, string> = {
  Period: ".",
  Comma: ",",
  Slash: "/",
  Backslash: "\\",
  BracketLeft: "[",
  BracketRight: "]",
  Minus: "-",
  Equal: "=",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  Space: "Space",
};

function normalizeKeyFromEvent(e: KeyboardEvent): string {
  const code = e.code || "";
  if (/^Key([A-Z])$/.test(code)) return code.slice(3).toUpperCase();
  if (/^Digit([0-9])$/.test(code)) return code.slice(5);
  if (CODE_KEY_MAP[code]) return CODE_KEY_MAP[code];
  if (e.key === " ") return "Space";
  if (e.key.length === 1) return e.key.toUpperCase();
  return e.key;
}

export function eventToShortcut(e: KeyboardEvent): string | null {
  const rawKey = e.key;
  if (!rawKey || ["Meta", "Control", "Alt", "Shift", "CapsLock", "Dead"].includes(rawKey)) {
    return null;
  }
  const key = normalizeKeyFromEvent(e);
  if (key === "Escape") return null;
  // Require at least one non-Shift modifier so normal typing is never captured
  if (!e.metaKey && !e.ctrlKey && !e.altKey) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Meta");
  parts.push(key);
  return parts.join("+");
}

export function matchesShortcut(e: KeyboardEvent, combo: string | undefined): boolean {
  if (!combo) return false;
  const parts = combo.split("+").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return false;

  let wantMeta = false;
  let wantCtrl = false;
  let wantAlt = false;
  let wantShift = false;
  let wantKey = "";

  for (const part of parts) {
    const low = part.toLowerCase();
    if (low === "meta" || low === "cmd" || low === "command") wantMeta = true;
    else if (low === "ctrl" || low === "control") wantCtrl = true;
    else if (low === "alt" || low === "opt" || low === "option") wantAlt = true;
    else if (low === "shift") wantShift = true;
    else wantKey = part.toUpperCase();
  }

  if (!wantKey) return false;
  if (e.metaKey !== wantMeta) return false;
  if (e.ctrlKey !== wantCtrl) return false;
  if (e.altKey !== wantAlt) return false;
  if (e.shiftKey !== wantShift) return false;

  const pressedKey = normalizeKeyFromEvent(e).toUpperCase();
  return pressedKey === wantKey;
}

export function formatShortcutKeys(combo: string | undefined): string[] {
  if (!combo) return [];
  const tokens = combo.split("+").map((p) => p.trim()).filter(Boolean);
  const mods: string[] = [];
  let mainKey = "";
  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (low === "ctrl" || low === "control") mods.push("⌃");
    else if (low === "alt" || low === "opt" || low === "option") mods.push("⌥");
    else if (low === "shift") mods.push("⇧");
    else if (low === "meta" || low === "cmd" || low === "command") mods.push("⌘");
    else mainKey = tok === "Space" ? "␣" : tok.toUpperCase();
  }
  // Order modifiers in standard macOS order: ⌃ ⌥ ⇧ ⌘
  const order = ["⌃", "⌥", "⇧", "⌘"];
  mods.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return mainKey ? [...mods, mainKey] : mods;
}
