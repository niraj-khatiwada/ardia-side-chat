import type { ShortcutMap } from "./shortcuts";

export interface ModelInfo {
  id: string;
  name: string;
  provider: string;
  variants: string[];
  contextLimit: number;
}

export interface QuickPrompt {
  id: string;
  label: string;
  prompt: string;
}

export type ThemeMode = "system" | "light" | "dark";

/** Binary browser grouping. Everything that is not Ardia is "non-ardia". */
export type BrowserGroup = "ardia" | "non-ardia";

/** User preference for group resolution; "auto" = detect, defaulting to "non-ardia". */
export type BrowserModePreference = "auto" | BrowserGroup;

export interface AppSettings {
  theme: ThemeMode;
  defaultModel: string;
  defaultEffort: string;
  selectionModel: string;
  selectionEffort: string;
  agent: string;
  cwd: string;
  autoApprove: boolean;
  includeTabByDefault: boolean;
  textSelectionPopup: boolean;
  notifyWhenDone: boolean;
  autoCloseBrowseTabs: boolean;
  isolateChatPerTab: boolean;
  browserMode: BrowserModePreference;
  shortcuts: ShortcutMap;
  blockedWebsites: string[];
}

export interface TabLink {
  text: string;
  href: string;
}

/** Readable page extraction returned by the content script / scripting fallback. */
export interface PageContextData {
  title: string;
  url: string;
  text: string;
  links: TabLink[];
  truncated?: boolean;
}

export interface TabContext {
  id?: number;
  title: string;
  url: string;
  domain: string;
  favIconUrl?: string;
  /** Readable page text captured at send time (non-ardia group only; see pageContext.ts). */
  content?: string;
  links?: TabLink[];
  contentTruncated?: boolean;
}

export interface AttachmentItem {
  name: string;
  displayName?: string;
  mime: string;
  dataBase64?: string;
  previewUrl?: string;
}

export interface WorkStep {
  name: string;
  status: string;
  detail?: string;
  url?: string;
  urls?: string[];
}

export interface WorkMeta {
  summary: string;
  steps: WorkStep[];
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  tabContext?: TabContext | null;
  extraTabs?: TabContext[];
  attachments?: AttachmentItem[];
  workMeta?: WorkMeta | null;
}

export interface ChatEntry {
  sessionId: string | null;
  needsFork?: boolean;
  pinned?: boolean;
  title: string;
  messages: ChatMessage[];
  totalTokens: number;
  updatedAt: number;
}

export interface HostStatus {
  connected: boolean;
  opencodeAvailable: boolean;
  /** Raw Ardia CLI presence on this machine. Only meaningful in the "ardia" group. */
  ardiaAvailable: boolean;
  /** Confirmed browser group ("ardia" | "non-ardia"), as resolved by the host. */
  browserGroup: BrowserGroup;
  /** True only when live browser tools can actually be used (ardia group + CLI present). */
  browserToolsAvailable: boolean;
  error: string | null;
}
