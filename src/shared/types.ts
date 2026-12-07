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
  shortcuts: ShortcutMap;
  blockedWebsites: string[];
}

export interface TabContext {
  id?: number;
  title: string;
  url: string;
  domain: string;
  favIconUrl?: string;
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
  ardiaAvailable: boolean;
  error: string | null;
}
