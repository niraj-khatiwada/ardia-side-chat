import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  applyTheme,
  DEFAULT_QUICK_PROMPTS,
  DEFAULT_SETTINGS,
  HOST_NAME,
  mergeAppSettings,
  migrateDefaultQuickPrompts,
} from "../shared/constants";
import { normalizeBrowserGroup, resolveBrowserGroupHint } from "../shared/browserGroup";
import { fetchPageContext, hasCapturedContentForUrl, withPageContext } from "../shared/pageContext";
import { matchesShortcut } from "../shared/shortcuts";
import { findBlockedTokenInText, findMatchingBlockRule, isUrlBlocked } from "../shared/siteBlock";
import { createTextStreamer, type TextStreamer } from "../shared/stream";
import { useOpenTabs } from "../shared/useOpenTabs";
import type {
  AppSettings,
  AttachmentItem,
  ChatEntry,
  ChatMessage,
  HostStatus,
  ModelInfo,
  QuickPrompt,
  TabContext,
  WorkMeta,
  WorkStep,
} from "../shared/types";

interface ActiveRun {
  chatKey: string;
  tabId: number | null;
  turnId: string;
  port: chrome.runtime.Port;
  streamer: TextStreamer | null;
  accText: string;
  streamingText: string | null;
  startedAt: number;
  steps: WorkStep[];
  liveWork: { summary: string; steps: WorkStep[] };
  timer: number | null;
  sessionId: string | null;
  needsFork: boolean;
  title: string;
  messages: ChatMessage[];
  totalTokens: number;
  finished: boolean;
}
import { ChatMessages } from "../components/ChatMessages";
import {
  CaptureIcon,
  ChevronDownIcon,
  CloseIcon,
  ComposeIcon,
  ExpandIcon,
  PinIcon,
  PlusIcon,
  SendIcon,
  ShieldOffIcon,
  StopIcon,
} from "../components/Icons";
import { ModelEffortPicker } from "../components/ModelEffortPicker";
import { ImageLightbox } from "../components/ImageLightbox";

export const SidePanelApp: React.FC = () => {
  const { isTabOpen, focusTab } = useOpenTabs();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [quickPrompts, setQuickPrompts] = useState<QuickPrompt[]>(DEFAULT_QUICK_PROMPTS);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [selectedEffort, setSelectedEffort] = useState("");
  const [hostStatus, setHostStatus] = useState<HostStatus>({
    connected: false,
    opencodeAvailable: false,
    ardiaAvailable: false,
    browserGroup: "non-ardia",
    browserToolsAvailable: false,
    error: null,
  });
  // Latest resolved/confirmed browser group ("ardia" | "non-ardia") for host payloads.
  const browserGroupRef = useRef<"ardia" | "non-ardia">("non-ardia");

  const [chatHistory, setChatHistory] = useState<Record<string, ChatEntry>>({});
  const [localChatKey, setLocalChatKey] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [needsFork, setNeedsFork] = useState(false);
  const [sessionTitle, setSessionTitle] = useState("New chat");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [totalTokens, setTotalTokens] = useState(0);

  const [activeTab, setActiveTab] = useState<TabContext | null>(null);
  const [includeTabContext, setIncludeTabContext] = useState(true);
  const [selectedQuote, setSelectedQuote] = useState<string | null>(null);
  const [mentionedTabs, setMentionedTabs] = useState<TabContext[]>([]);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [activeQuickPrompt, setActiveQuickPrompt] = useState<QuickPrompt | null>(null);
  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [prompt, setPrompt] = useState("");

  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [sessionIndex, setSessionIndex] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [fallbackPreview, setFallbackPreview] = useState<{ src: string; name: string } | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);
  const [mentionTabs, setMentionTabs] = useState<TabContext[] | null>(null);
  const [mentionAllTabs, setMentionAllTabs] = useState<TabContext[]>([]);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionIndex, setMentionIndex] = useState(0);

  const openImagePreview = useCallback((src: string, name = "Preview") => {
    chrome.runtime.sendMessage({ type: "preview_image", src, name }, (resp?: { ok?: boolean }) => {
      if (chrome.runtime.lastError || !resp?.ok) {
        setFallbackPreview({ src, name });
      }
    });
  }, []);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [liveWork, setLiveWork] = useState<{ summary: string; steps: WorkStep[] } | null>(null);
  const [runningKeys, setRunningKeys] = useState<string[]>([]);

  useEffect(() => {
    const notifyFocus = (focused: boolean) => {
      chrome.runtime.sendMessage({ type: "agent_panel_focus", focused }, () => { void chrome.runtime.lastError; });
    };
    notifyFocus(document.hasFocus());
    const onFocus = () => notifyFocus(true);
    const onBlur = () => notifyFocus(false);
    window.addEventListener("focus", onFocus);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("blur", onBlur);
      notifyFocus(false);
    };
  }, []);

  const controlPortRef = useRef<chrome.runtime.Port | null>(null);

  // Keep the browser-group hint in sync with the user's browserMode preference.
  useEffect(() => {
    let cancelled = false;
    void resolveBrowserGroupHint(settings.browserMode).then((group) => {
      if (!cancelled) browserGroupRef.current = group;
    });
    return () => {
      cancelled = true;
    };
  }, [settings.browserMode]);
  const runsRef = useRef<Map<string, ActiveRun>>(new Map());
  const chatHistoryRef = useRef<Record<string, ChatEntry>>({});
  const tabSessionsRef = useRef<Record<string, string>>({});
  const activeTabIdRef = useRef<number | null>(null);
  const myWindowIdRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sessionListRef = useRef<HTMLDivElement>(null);

  const syncRunningKeys = useCallback(() => {
    setRunningKeys(Array.from(runsRef.current.keys()));
  }, []);

  // Refs for latest state inside Native Messaging callbacks
  const stateRef = useRef({
    localChatKey,
    sessionId,
    needsFork,
    sessionTitle,
    messages,
    totalTokens,
    activeTab,
    settings,
  });
  stateRef.current = {
    localChatKey,
    sessionId,
    needsFork,
    sessionTitle,
    messages,
    totalTokens,
    activeTab,
    settings,
  };

  const scrollToBottom = useCallback(() => {
    if (canvasRef.current) {
      canvasRef.current.scrollTop = canvasRef.current.scrollHeight;
    }
  }, []);

  const persistChat = useCallback(
    (
      override: Partial<{
        key: string | null;
        migrateFrom: string | null;
        sessionId: string | null;
        needsFork: boolean;
        title: string;
        messages: ChatMessage[];
        totalTokens: number;
        tabId: number | null;
      }> = {}
    ) => {
      const cur = stateRef.current;
      const key = override.key !== undefined ? override.key : cur.localChatKey;
      if (!key) return;
      const targetTabId = override.tabId !== undefined ? override.tabId : (cur.activeTab?.id ?? activeTabIdRef.current);
      chrome.storage.local.get(["chatHistory", "tabSessions"], (res) => {
        const hist: Record<string, ChatEntry> = { ...((res.chatHistory as Record<string, ChatEntry>) || {}) };
        const tabs: Record<string, string> = { ...((res.tabSessions as Record<string, string>) || {}) };
        if (override.migrateFrom && override.migrateFrom !== key) {
          if (hist[override.migrateFrom]) {
            const oldPinned = hist[override.migrateFrom].pinned;
            delete hist[override.migrateFrom];
            if (oldPinned && !hist[key]?.pinned) {
              hist[key] = { ...(hist[key] || ({} as ChatEntry)), pinned: true };
            }
          }
          for (const [tid, mapped] of Object.entries(tabs)) {
            if (mapped === override.migrateFrom) tabs[tid] = key;
          }
        }
        hist[key] = {
          sessionId: override.sessionId !== undefined ? override.sessionId : cur.sessionId,
          needsFork: override.needsFork !== undefined ? override.needsFork : cur.needsFork,
          pinned: hist[key]?.pinned,
          title: override.title !== undefined ? override.title : cur.sessionTitle,
          messages: override.messages !== undefined ? override.messages : cur.messages,
          totalTokens: override.totalTokens !== undefined ? override.totalTokens : cur.totalTokens,
          updatedAt: Date.now(),
        };
        if (typeof targetTabId === "number") {
          tabs[String(targetTabId)] = key;
        }
        chatHistoryRef.current = hist;
        tabSessionsRef.current = tabs;
        setChatHistory(hist);
        chrome.storage.local.set({ chatHistory: hist, tabSessions: tabs, lastChatKey: key });
      });
    },
    []
  );

  const resetViewToNewChat = useCallback((clearTabBinding = false) => {
    setSessionId(null);
    setNeedsFork(false);
    setLocalChatKey(null);
    setSessionTitle("New chat");
    setMessages([]);
    setTotalTokens(0);
    setIsStreaming(false);
    setStreamingText(null);
    setLiveWork(null);
    if (clearTabBinding) {
      const tid = stateRef.current.activeTab?.id ?? activeTabIdRef.current;
      if (typeof tid === "number") {
        delete tabSessionsRef.current[String(tid)];
        chrome.storage.local.get(["tabSessions"], (res) => {
          const tabs = { ...((res.tabSessions as Record<string, string>) || {}) };
          delete tabs[String(tid)];
          tabSessionsRef.current = tabs;
          chrome.storage.local.set({ tabSessions: tabs, lastChatKey: null });
        });
      }
    }
  }, []);

  const loadChatByKey = useCallback(
    (key: string, histSource?: Record<string, ChatEntry>, bindToCurrentTab = false) => {
      const apply = (hist: Record<string, ChatEntry>) => {
        const activeRun = runsRef.current.get(key);
        const entry = hist[key];
        if (!entry && !activeRun) return;
        setLocalChatKey(key);
        setSessionId(activeRun ? activeRun.sessionId : entry?.sessionId || (key.startsWith("local-") ? null : key));
        setNeedsFork(activeRun ? activeRun.needsFork : Boolean(entry?.needsFork));
        setSessionTitle(activeRun ? activeRun.title : entry?.title || "Untitled chat");
        setMessages(activeRun ? activeRun.messages.slice() : Array.isArray(entry?.messages) ? entry!.messages.slice() : []);
        setTotalTokens(activeRun ? activeRun.totalTokens : entry?.totalTokens || 0);
        if (activeRun) {
          setIsStreaming(true);
          setStreamingText(activeRun.streamingText);
          setLiveWork({ ...activeRun.liveWork, steps: activeRun.liveWork.steps.slice() });
        } else {
          setIsStreaming(false);
          setStreamingText(null);
          setLiveWork(null);
        }
        if (bindToCurrentTab) {
          const tid = stateRef.current.activeTab?.id ?? activeTabIdRef.current;
          if (typeof tid === "number") {
            tabSessionsRef.current[String(tid)] = key;
            chrome.storage.local.get(["tabSessions"], (res) => {
              const tabs = { ...((res.tabSessions as Record<string, string>) || {}), [String(tid)]: key };
              tabSessionsRef.current = tabs;
              chrome.storage.local.set({ tabSessions: tabs, lastChatKey: key });
            });
          }
        }
        setTimeout(scrollToBottom, 20);
      };
      if (histSource) {
        apply(histSource);
      } else {
        chrome.storage.local.get(["chatHistory"], (res) => {
          const hist = (res.chatHistory as Record<string, ChatEntry>) || {};
          chatHistoryRef.current = hist;
          setChatHistory(hist);
          apply(hist);
        });
      }
    },
    [scrollToBottom]
  );

  const buildWorkMeta = (run: ActiveRun, cancelled: boolean): WorkMeta | null => {
    const secs = Math.max(1, Math.round((Date.now() - run.startedAt) / 1000));
    let summary = "";
    if (run.steps.length === 0 && !cancelled) {
      if (secs > 1) summary = `Thought for ${secs}s`;
    } else {
      const stepText = run.steps.length > 0 ? ` · ${run.steps.length} ${run.steps.length === 1 ? "step" : "steps"}` : "";
      summary = cancelled ? `Stopped after ${secs}s${stepText}` : `Worked for ${secs}s${stepText}`;
    }
    return summary ? { summary, steps: run.steps.slice() } : null;
  };

  const refreshActiveTab = useCallback(async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (typeof tab?.id === "number") {
        activeTabIdRef.current = tab.id;
      }
      if (!tab?.url || tab.url.startsWith("chrome://") || tab.url.startsWith("ardia://")) {
        setActiveTab(null);
        return tab?.id ? { id: tab.id, tab: null as TabContext | null } : null;
      }
      let domain = "";
      try { domain = new URL(tab.url).hostname.replace(/^www\./, ""); } catch {}
      const info: TabContext = {
        id: tab.id,
        title: tab.title || domain || "Current tab",
        url: tab.url,
        domain,
        favIconUrl: tab.favIconUrl || "",
      };
      setActiveTab(info);
      return { id: tab.id ?? null, tab: info };
    } catch {
      return null;
    }
  }, []);

  // Connect Native Messaging Host & Load Storage
  useEffect(() => {
    const closeMenus = () => {
      setSessionMenuOpen(false);
      setMentionTabs(null);
      setSlashQuery(null);
    };
    document.addEventListener("click", closeMenus);

    const switchToTabChat = (tabId: number) => {
      if (stateRef.current.settings.isolateChatPerTab === false) return;
      const mappedKey = tabSessionsRef.current[String(tabId)];
      if (mappedKey && (runsRef.current.has(mappedKey) || chatHistoryRef.current[mappedKey])) {
        if (stateRef.current.localChatKey !== mappedKey) {
          loadChatByKey(mappedKey, chatHistoryRef.current);
        }
      } else {
        resetViewToNewChat(false);
      }
    };

    const onTabActivated = (activeInfo: chrome.tabs.TabActiveInfo) => {
      if (myWindowIdRef.current !== null && activeInfo.windowId !== myWindowIdRef.current) return;
      const prevTabId = activeTabIdRef.current;
      void refreshActiveTab().then((res) => {
        const currentId = res?.id ?? activeInfo.tabId;
        if (typeof currentId === "number" && currentId !== prevTabId) {
          switchToTabChat(currentId);
        }
      });
    };
    chrome.windows.getCurrent((win) => {
      if (typeof win?.id === "number") myWindowIdRef.current = win.id;
    });
    const onTabUpdated = (_tabId: number, info: chrome.tabs.TabChangeInfo) => {
      if (info.status === "complete" || info.title || info.url) void refreshActiveTab();
    };
    const onTabRemoved = (tabId: number) => {
      const key = String(tabId);
      if (tabSessionsRef.current[key]) {
        delete tabSessionsRef.current[key];
        chrome.storage.local.get(["tabSessions"], (res) => {
          const tabs = { ...((res.tabSessions as Record<string, string>) || {}) };
          delete tabs[key];
          tabSessionsRef.current = tabs;
          chrome.storage.local.set({ tabSessions: tabs });
        });
      }
    };
    chrome.tabs.onActivated.addListener(onTabActivated);
    chrome.tabs.onUpdated.addListener(onTabUpdated);
    chrome.tabs.onRemoved.addListener(onTabRemoved);

    const onRuntimeMsg = (msg: Record<string, unknown>) => {
      if (msg?.type === "close_sidepanel") {
        window.close();
      } else if (msg?.type === "selection_attached" && msg.selection) {
        const sel = msg.selection as { text?: string };
        if (sel.text) {
          setSelectedQuote(sel.text);
          chrome.storage.local.remove("pendingSelection");
          inputRef.current?.focus();
        }
      } else if (msg?.type === "continue_chat_ready" && typeof msg.chatKey === "string") {
        chrome.storage.local.remove("pendingChatKey");
        loadChatByKey(msg.chatKey, undefined, true);
        inputRef.current?.focus();
      } else if (msg?.type === "capture_attached" && msg.capture) {
        const cap = msg.capture as AttachmentItem;
        setIsCapturing(false);
        setAttachments((prev) => {
          const nextNum = prev.filter((a) => a.name.startsWith("capture-")).length + 1;
          const stamped: AttachmentItem = {
            ...cap,
            displayName: `capture-${nextNum}`,
            name: `capture-${nextNum}-${Date.now()}.jpg`,
          };
          return [...prev, stamped];
        });
        inputRef.current?.focus();
      } else if (msg?.type === "capture_closed") {
        setIsCapturing(false);
      } else if (msg?.type === "capture_error" && typeof msg.message === "string") {
        setIsCapturing(false);
        showToast(msg.message);
      }
    };
    chrome.runtime.onMessage.addListener(onRuntimeMsg);

    const onStorageChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      if (changes.settings?.newValue) {
        const next = mergeAppSettings(changes.settings.newValue as Partial<AppSettings>);
        setSettings(next);
        applyTheme(next.theme);
        setIncludeTabContext(next.includeTabByDefault);
        if (next.defaultModel) {
          setSelectedModel(next.defaultModel);
          setSelectedEffort(next.defaultEffort || "");
        }
      }
      if (Array.isArray(changes.quickPrompts?.newValue)) {
        setQuickPrompts(changes.quickPrompts.newValue as QuickPrompt[]);
      }
      if (changes.chatHistory?.newValue) {
        const nextHist = changes.chatHistory.newValue as Record<string, ChatEntry>;
        chatHistoryRef.current = nextHist;
        setChatHistory(nextHist);
      }
      if (changes.tabSessions?.newValue) {
        tabSessionsRef.current = changes.tabSessions.newValue as Record<string, string>;
      }
    };
    chrome.storage.onChanged.addListener(onStorageChanged);

    // Control Native Messaging port (health + model list; each chat run uses its own dedicated port)
    let port: chrome.runtime.Port | null = null;
    try {
      port = chrome.runtime.connectNative(HOST_NAME);
      controlPortRef.current = port;
      setHostStatus((s) => ({ ...s, connected: true, error: null }));

      port.onMessage.addListener((msg) => {
        switch (msg.type) {
          case "pong": {
            const confirmedGroup = normalizeBrowserGroup(msg.browserGroup);
            if (confirmedGroup) browserGroupRef.current = confirmedGroup;
            setHostStatus((s) => ({
              ...s,
              opencodeAvailable: Boolean(msg.opencodeAvailable),
              ardiaAvailable: Boolean(msg.ardiaAvailable),
              browserGroup: confirmedGroup ?? s.browserGroup,
              browserToolsAvailable: Boolean(msg.browserToolsAvailable),
              error: msg.opencodeAvailable ? null : "OpenCode CLI not found at ~/.opencode/bin/opencode.",
            }));
            break;
          }

          case "models": {
            const list: ModelInfo[] = (msg.models || []).map((m: string | ModelInfo) =>
              typeof m === "string"
                ? { id: m, name: "", provider: m.split("/")[0], variants: [], contextLimit: 200000 }
                : m
            );
            setModels(list);
            setSelectedModel((prev) => {
              if (prev) return prev;
              const def = stateRef.current.settings.defaultModel;
              const pick =
                (def && list.find((x) => x.id === def)?.id) ||
                list.find((x) => x.id.includes("haiku-5-5"))?.id ||
                list.find((x) => x.id.includes("sonnet"))?.id ||
                list[0]?.id ||
                "";
              if (pick) chrome.storage.local.set({ selectedModel: pick });
              return pick;
            });
            break;
          }
        }
      });

      port.onDisconnect.addListener(() => {
        const err = chrome.runtime.lastError?.message || "Native host disconnected.";
        controlPortRef.current = null;
        setHostStatus((s) => ({ ...s, connected: false, error: `OpenCode host offline: ${err}\nRun host/install.sh and reload.` }));
      });

      void resolveBrowserGroupHint(stateRef.current.settings.browserMode).then((group) => {
        browserGroupRef.current = group;
        try {
          port?.postMessage({ type: "ping", browserGroup: group });
        } catch {}
      });
      port.postMessage({ type: "list_models" });
    } catch (err) {
      setHostStatus((s) => ({ ...s, connected: false, error: `Failed to connect: ${(err as Error).message}` }));
    }

    // Hydrate storage
    chrome.storage.local.get(
      ["settings", "quickPrompts", "selectedModel", "selectedEffort", "chatHistory", "tabSessions", "lastChatKey", "pendingSelection", "pendingChatKey"],
      async (res) => {
        const mergedSettings: AppSettings = mergeAppSettings(res.settings as Partial<AppSettings>);
        setSettings(mergedSettings);
        setIncludeTabContext(mergedSettings.includeTabByDefault);
        applyTheme(mergedSettings.theme);

        if (Array.isArray(res.quickPrompts) && res.quickPrompts.length > 0) {
          const migrated = migrateDefaultQuickPrompts(res.quickPrompts as QuickPrompt[]);
          setQuickPrompts(migrated);
          chrome.storage.local.set({ quickPrompts: migrated });
        }
        const initModel = mergedSettings.defaultModel || (res.selectedModel as string) || "";
        if (initModel) setSelectedModel(initModel);
        const initEffort = mergedSettings.defaultModel
          ? mergedSettings.defaultEffort || ""
          : (res.selectedEffort as string) || "";
        setSelectedEffort(initEffort);

        const hist = (res.chatHistory as Record<string, ChatEntry>) || {};
        const tabsMap = (res.tabSessions as Record<string, string>) || {};
        chatHistoryRef.current = hist;
        tabSessionsRef.current = tabsMap;
        setChatHistory(hist);

        const tabRes = await refreshActiveTab();
        const curTabId = tabRes?.id ?? null;
        const tabKey = curTabId !== null ? tabsMap[String(curTabId)] : null;
        const pendingKey = res.pendingChatKey as string | undefined;
        const restoreKey =
          pendingKey ||
          (mergedSettings.isolateChatPerTab !== false ? tabKey : tabKey || (res.lastChatKey as string));
        if (pendingKey) chrome.storage.local.remove("pendingChatKey");
        if (restoreKey && hist[restoreKey]) {
          loadChatByKey(restoreKey, hist, Boolean(pendingKey));
        }
        const pendingSel = res.pendingSelection as { text?: string } | undefined;
        if (pendingSel?.text) {
          setSelectedQuote(pendingSel.text);
          chrome.storage.local.remove("pendingSelection");
        }
      }
    );

    return () => {
      document.removeEventListener("click", closeMenus);
      chrome.tabs.onActivated.removeListener(onTabActivated);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
      chrome.tabs.onRemoved.removeListener(onTabRemoved);
      chrome.runtime.onMessage.removeListener(onRuntimeMsg);
      chrome.storage.onChanged.removeListener(onStorageChanged);
      port?.disconnect();
      for (const run of runsRef.current.values()) {
        if (run.timer !== null) clearInterval(run.timer);
        chrome.runtime.sendMessage({ type: "agent_turn_end", turnId: run.turnId }, () => { void chrome.runtime.lastError; });
        try {
          run.port.postMessage({ type: "abort" });
          run.port.disconnect();
        } catch {}
      }
      runsRef.current.clear();
    };
  }, [loadChatByKey, refreshActiveTab, resetViewToNewChat, showToast]);

  const handleFiles = (fileList: FileList | File[]) => {
    for (const file of Array.from(fileList)) {
      if (file.size > 10 * 1024 * 1024) {
        showToast(`Skipped "${file.name}" (exceeds 10MB limit).`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        const base64 = res.includes(",") ? res.split(",")[1] : res;
        setAttachments((prev) => [
          ...prev,
          {
            name: file.name,
            mime: file.type || "",
            dataBase64: base64,
            previewUrl: file.type?.startsWith("image/") ? res : "",
          },
        ]);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSelectModel = (modelId: string) => {
    setSelectedModel(modelId);
    chrome.storage.local.set({ selectedModel: modelId });
    const obj = models.find((m) => m.id === modelId);
    if (selectedEffort && !(obj?.variants || []).includes(selectedEffort)) {
      setSelectedEffort("");
      chrome.storage.local.set({ selectedEffort: "" });
    }
  };

  const handleSelectEffort = (eff: string) => {
    setSelectedEffort(eff);
    chrome.storage.local.set({ selectedEffort: eff });
  };

  const startNewChat = () => {
    resetViewToNewChat(true);
  };

  const dispatchToHost = (
    apiPrompt: string,
    opts: {
      chatKey: string;
      chatSessionId: string | null;
      chatNeedsFork: boolean;
      chatTitle: string;
      initialMessages: ChatMessage[];
      initialTokens: number;
      tabContext: TabContext | null;
      extraTabs: TabContext[];
      selectedQuote?: string;
      files?: AttachmentItem[];
    }
  ) => {
    if (!hostStatus.connected) return;

    let runPort: chrome.runtime.Port;
    try {
      runPort = chrome.runtime.connectNative(HOST_NAME);
    } catch (err) {
      showToast(`Failed to connect to host: ${(err as Error).message}`);
      return;
    }

    const turnId = `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const tabId = opts.tabContext?.id ?? activeTab?.id ?? activeTabIdRef.current;
    const attachedTabIds: number[] = [];
    if (typeof opts.tabContext?.id === "number") attachedTabIds.push(opts.tabContext.id);
    for (const et of opts.extraTabs || []) {
      if (typeof et?.id === "number") attachedTabIds.push(et.id);
    }
    const keepOpenedTabs =
      /\b(open|launch|go to|navigate to|pull up)\b.*\b(tab|page|site|url|link|https?:|\.com|\.org|\.io|\.dev)\b|\bopen\s+(https?:|www\.|[a-z0-9-]+\.[a-z]{2,})/i.test(
        apiPrompt
      );
    chrome.runtime.sendMessage(
      {
        type: "agent_turn_start",
        turnId,
        autoClose: settings.autoCloseBrowseTabs !== false,
        attachedTabIds,
        keepOpenedTabs,
      },
      () => { void chrome.runtime.lastError; }
    );

    const startedAt = Date.now();
    const run: ActiveRun = {
      chatKey: opts.chatKey,
      tabId: typeof tabId === "number" ? tabId : null,
      turnId,
      port: runPort,
      streamer: null,
      accText: "",
      streamingText: null,
      startedAt,
      steps: [],
      liveWork: { summary: "Working · 0s", steps: [] },
      timer: null,
      sessionId: opts.chatSessionId,
      needsFork: opts.chatNeedsFork,
      title: opts.chatTitle,
      messages: opts.initialMessages.slice(),
      totalTokens: opts.initialTokens,
      finished: false,
    };

    const isViewingRun = () => stateRef.current.localChatKey === run.chatKey;

    run.timer = window.setInterval(() => {
      if (run.finished) return;
      const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const latest = run.steps[run.steps.length - 1];
      run.liveWork = {
        summary: latest ? `Working · ${secs}s · ${latest.name}` : `Working · ${secs}s`,
        steps: run.steps.slice(),
      };
      if (isViewingRun()) setLiveWork({ ...run.liveWork, steps: run.liveWork.steps.slice() });
    }, 500);

    const finalizeRun = (finalMessages: ChatMessage[], notifyDone = false, previewText = "") => {
      if (run.finished) return;
      run.finished = true;
      if (run.timer !== null) {
        clearInterval(run.timer);
        run.timer = null;
      }
      run.messages = finalMessages;
      runsRef.current.delete(run.chatKey);
      syncRunningKeys();
      chrome.runtime.sendMessage({ type: "agent_turn_end", turnId: run.turnId }, () => { void chrome.runtime.lastError; });
      try { run.port.disconnect(); } catch {}

      persistChat({
        key: run.chatKey,
        sessionId: run.sessionId,
        needsFork: run.needsFork,
        title: run.title,
        messages: finalMessages,
        totalTokens: run.totalTokens,
        tabId: run.tabId,
      });

      const viewing = isViewingRun();
      if (viewing) {
        setMessages(finalMessages);
        setStreamingText(null);
        setLiveWork(null);
        setIsStreaming(false);
      }

      if (
        notifyDone &&
        stateRef.current.settings.notifyWhenDone &&
        (!viewing || !document.hasFocus() || document.visibilityState !== "visible") &&
        chrome.notifications
      ) {
        const preview = (previewText || "Task completed.").replace(/[#*`>_]/g, "").replace(/\s+/g, " ").trim().slice(0, 140);
        chrome.notifications.create(`ardia-done-${Date.now()}`, {
          type: "basic",
          iconUrl: chrome.runtime.getURL("icon.png"),
          title: run.title !== "New chat" ? run.title : "Chat",
          message: preview || "OpenCode finished your task.",
        });
      }
    };

    runPort.onMessage.addListener((msg) => {
      if (run.finished) return;
      switch (msg.type) {
        case "session":
          if (msg.sessionId) {
            const oldKey = run.chatKey;
            const newKey = String(msg.sessionId);
            if (oldKey !== newKey) {
              runsRef.current.delete(oldKey);
              run.chatKey = newKey;
              runsRef.current.set(newKey, run);
              syncRunningKeys();
            }
            run.sessionId = newKey;
            run.needsFork = false;
            if (stateRef.current.localChatKey === oldKey) {
              setSessionId(newKey);
              setNeedsFork(false);
              setLocalChatKey(newKey);
            }
            persistChat({
              key: newKey,
              migrateFrom: oldKey,
              sessionId: newKey,
              needsFork: false,
              title: run.title,
              messages: run.messages,
              totalTokens: run.totalTokens,
              tabId: run.tabId,
            });
          }
          break;

        case "thinking":
        case "tool": {
          const step: WorkStep =
            msg.type === "thinking"
              ? { name: "thinking", status: "", detail: msg.text || "" }
              : {
                  name: msg.name || "tool",
                  status: msg.status || "",
                  detail: msg.detail || "",
                  url: msg.url || undefined,
                  urls: Array.isArray(msg.urls) ? msg.urls : undefined,
                };
          run.steps.push(step);
          const secs = Math.max(1, Math.round((Date.now() - run.startedAt) / 1000));
          run.liveWork = { summary: `Working · ${secs}s · ${step.name}`, steps: run.steps.slice() };
          if (isViewingRun()) setLiveWork({ ...run.liveWork, steps: run.liveWork.steps.slice() });
          break;
        }

        case "usage":
          if (msg.totalTokens) {
            run.totalTokens = msg.totalTokens;
            if (isViewingRun()) setTotalTokens(msg.totalTokens);
            persistChat({
              key: run.chatKey,
              sessionId: run.sessionId,
              needsFork: run.needsFork,
              title: run.title,
              messages: run.messages,
              totalTokens: run.totalTokens,
              tabId: run.tabId,
            });
          }
          break;

        case "delta":
          if (!run.streamer) {
            run.accText = "";
            run.streamingText = "";
            if (isViewingRun()) setStreamingText("");
            run.streamer = createTextStreamer(
              (partial) => {
                run.streamingText = partial;
                if (isViewingRun()) setStreamingText(partial);
              },
              () => {
                if (isViewingRun()) scrollToBottom();
              }
            );
          }
          run.accText += msg.text || "";
          run.streamer.push(msg.text || "");
          break;

        case "done": {
          run.streamer?.flush();
          run.streamer = null;
          const workMeta = buildWorkMeta(run, false);
          const finalReply = run.accText;
          if (msg.sessionId) run.sessionId = String(msg.sessionId);
          const nextMsgs = finalReply
            ? [...run.messages, { role: "assistant" as const, text: finalReply, workMeta }]
            : run.messages;
          finalizeRun(nextMsgs, true, finalReply);
          break;
        }

        case "aborted": {
          run.streamer?.flush();
          run.streamer = null;
          const workMeta = buildWorkMeta(run, true);
          const partial = run.accText;
          const nextMsgs = partial
            ? [...run.messages, { role: "assistant" as const, text: partial, workMeta }]
            : run.messages;
          finalizeRun(nextMsgs, false);
          break;
        }

        case "error": {
          run.streamer = null;
          const nextMsgs: ChatMessage[] = [
            ...run.messages,
            { role: "assistant", text: `Error: ${msg.message || "Unknown error"}` },
          ];
          finalizeRun(nextMsgs, false);
          break;
        }
      }
    });

    runPort.onDisconnect.addListener(() => {
      if (run.finished) return;
      const err = chrome.runtime.lastError?.message || "Native host disconnected.";
      const nextMsgs: ChatMessage[] = [
        ...run.messages,
        { role: "assistant", text: `Error: ${err}` },
      ];
      finalizeRun(nextMsgs, false);
    });

    runsRef.current.set(run.chatKey, run);
    syncRunningKeys();
    setIsStreaming(true);
    setStreamingText(null);
    setLiveWork({ summary: "Working · 0s", steps: [] });

    const modelWithEffort = selectedModel && selectedEffort ? `${selectedModel}#${selectedEffort}` : selectedModel;
    runPort.postMessage({
      type: "send_message",
      sessionId: opts.chatSessionId,
      fork: Boolean(opts.chatNeedsFork && opts.chatSessionId),
      model: modelWithEffort,
      prompt: apiPrompt,
      files: opts.files || [],
      tabContext: opts.tabContext,
      selectedQuote: opts.selectedQuote || "",
      extraTabs: opts.extraTabs,
      autoApprove: true,
      autoCloseBrowseTabs: settings.autoCloseBrowseTabs !== false,
      blockedWebsites: settings.blockedWebsites || [],
      agent: settings.agent,
      cwd: settings.cwd,
      browserGroup: browserGroupRef.current,
    });
    setTimeout(scrollToBottom, 20);
  };

  const handleRegenerate = (assistantIdx: number) => {
    if (isStreaming || !hostStatus.connected) return;
    let userIdx = assistantIdx - 1;
    while (userIdx >= 0 && messages[userIdx].role !== "user") userIdx--;
    if (userIdx < 0) return;
    const userMsg = messages[userIdx];
    const trimmedMsgs = messages.slice(0, userIdx + 1);
    const chatKey = localChatKey || sessionId || `local-${Date.now()}`;
    setLocalChatKey(chatKey);
    setMessages(trimmedMsgs);
    persistChat({ key: chatKey, messages: trimmedMsgs });
    dispatchToHost(userMsg.text, {
      chatKey,
      chatSessionId: sessionId,
      chatNeedsFork: needsFork,
      chatTitle: sessionTitle,
      initialMessages: trimmedMsgs,
      initialTokens: totalTokens,
      tabContext: userMsg.tabContext || null,
      extraTabs: userMsg.extraTabs || [],
    });
  };

  const handleEditMessage = (userIdx: number, newText: string) => {
    if (isStreaming || !hostStatus.connected) return;
    const oldMsg = messages[userIdx];
    if (!oldMsg || oldMsg.role !== "user") return;
    const updatedUser: ChatMessage = { ...oldMsg, text: newText };
    const trimmedMsgs = [...messages.slice(0, userIdx), updatedUser];
    const chatKey = localChatKey || sessionId || `local-${Date.now()}`;
    setLocalChatKey(chatKey);
    setMessages(trimmedMsgs);
    persistChat({ key: chatKey, messages: trimmedMsgs });
    dispatchToHost(newText, {
      chatKey,
      chatSessionId: sessionId,
      chatNeedsFork: needsFork,
      chatTitle: sessionTitle,
      initialMessages: trimmedMsgs,
      initialTokens: totalTokens,
      tabContext: updatedUser.tabContext || null,
      extraTabs: updatedUser.extraTabs || [],
    });
  };

  const sendCurrentPrompt = async () => {
    if (activeTab?.url && isUrlBlocked(activeTab.url, settings.blockedWebsites)) {
      showToast("AI features are blocked on this website.");
      return;
    }
    if (isStreaming) {
      const activeRun = localChatKey ? runsRef.current.get(localChatKey) : undefined;
      activeRun?.port.postMessage({ type: "abort" });
      return;
    }
    const trimmed = prompt.trim();
    if ((!trimmed && !activeQuickPrompt) || !hostStatus.connected) return;

    const blockedTabMatch =
      (includeTabContext && activeTab?.url ? findMatchingBlockRule(activeTab.url, settings.blockedWebsites) : null) ||
      mentionedTabs.map((t) => findMatchingBlockRule(t.url, settings.blockedWebsites)).find(Boolean) ||
      null;
    if (blockedTabMatch) {
      showToast(`Cannot send blocked website (${blockedTabMatch}).`);
      return;
    }

    const apiPrompt = activeQuickPrompt
      ? trimmed
        ? `${activeQuickPrompt.prompt}\n\n${trimmed}`
        : activeQuickPrompt.prompt
      : trimmed;

    const promptBlockedMatch = findBlockedTokenInText(apiPrompt, settings.blockedWebsites);
    if (promptBlockedMatch) {
      showToast(`Prompt references blocked website (${promptBlockedMatch}).`);
      return;
    }

    // Snapshot composer state and clear it immediately — page-context capture
    // below is async and must not make send feel laggy.
    const filesToSend = attachments.slice();
    const attachmentsSnapshot = attachments.map((a) => ({
      name: a.name,
      displayName: a.displayName,
      mime: a.mime,
      previewUrl: a.previewUrl,
    }));
    const mentionedSnapshot = mentionedTabs.slice();
    const quoteToSend = selectedQuote || "";
    const blockedWebsites = settings.blockedWebsites || [];

    setPrompt("");
    setActiveQuickPrompt(null);
    setSlashQuery(null);
    setAttachments([]);
    setMentionedTabs([]);
    setSelectedQuote(null);
    if (inputRef.current) inputRef.current.style.height = "auto";

    // Non-ardia group: attach readable page content so the agent can read
    // logged-in pages without the ardia CLI. Ardia group never fetches this —
    // the agent reads pages itself there, and the host ignores content anyway.
    let tabContext: TabContext | null = includeTabContext && activeTab ? { ...activeTab } : null;
    let extraTabsToSend = mentionedSnapshot;
    if (browserGroupRef.current !== "ardia") {
      // Once per tab per chat: the session already retains earlier captures,
      // so re-sending the same page every turn only burns tokens.
      if (
        tabContext?.id != null &&
        !isUrlBlocked(tabContext.url, blockedWebsites) &&
        !hasCapturedContentForUrl(messages, tabContext.url)
      ) {
        const pc = await fetchPageContext(tabContext.id);
        if (pc) tabContext = withPageContext(tabContext, pc);
      }
      extraTabsToSend = await Promise.all(
        mentionedSnapshot.map(async (t) => {
          if (t.id == null || isUrlBlocked(t.url, blockedWebsites)) return t;
          if (hasCapturedContentForUrl(messages, t.url)) return t;
          const pc = await fetchPageContext(t.id);
          return pc ? withPageContext(t, pc) : t;
        })
      );
    }

    const chatKey = localChatKey || sessionId || `local-${Date.now()}`;
    const nextTitle =
      !sessionId && sessionTitle === "New chat"
        ? apiPrompt.replace(/\n/g, " ").slice(0, 32) + (apiPrompt.length > 32 ? "…" : "")
        : sessionTitle;

    const userMsg: ChatMessage = {
      role: "user",
      text: apiPrompt,
      tabContext,
      extraTabs: extraTabsToSend,
      attachments: attachmentsSnapshot,
    };
    const nextMsgs = [...messages, userMsg];

    setLocalChatKey(chatKey);
    setSessionTitle(nextTitle);
    setMessages(nextMsgs);
    persistChat({ key: chatKey, title: nextTitle, messages: nextMsgs });

    dispatchToHost(apiPrompt, {
      chatKey,
      chatSessionId: sessionId,
      chatNeedsFork: needsFork,
      chatTitle: nextTitle,
      initialMessages: nextMsgs,
      initialTokens: totalTokens,
      tabContext,
      extraTabs: extraTabsToSend,
      selectedQuote: quoteToSend,
      files: filesToSend,
    });
  };

  const slashMatches =
    slashQuery !== null
      ? quickPrompts.filter(
          (qp) =>
            !slashQuery ||
            qp.label.toLowerCase().includes(slashQuery.toLowerCase()) ||
            qp.prompt.toLowerCase().includes(slashQuery.toLowerCase())
        )
      : [];

  const handlePromptChange = async (val: string) => {
    setPrompt(val);
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
      inputRef.current.style.height = `${Math.min(inputRef.current.scrollHeight, 140)}px`;
    }
    // Only trigger "/" when input starts with "/" (nothing before it) and no quick prompt is active yet
    if (!activeQuickPrompt && /^\/([^\s]*)$/.test(val)) {
      setSlashQuery(val.slice(1));
      setSlashIndex(0);
      setMentionTabs(null);
      return;
    } else if (slashQuery !== null) {
      setSlashQuery(null);
    }

    const match = /(?:^|\s)@([^\s]*)$/.exec(val);
    if (match) {
      const q = match[1].toLowerCase();
      try {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        const allWeb = tabs
          .filter(
            (t) =>
              t.url &&
              !t.url.startsWith("chrome://") &&
              !t.url.startsWith("ardia://") &&
              !t.url.startsWith("chrome-extension://") &&
              !isUrlBlocked(t.url, settings.blockedWebsites)
          )
          .map((t) => {
            let domain = "";
            try { domain = new URL(t.url!).hostname.replace(/^www\./, ""); } catch {}
            return { id: t.id, title: t.title || domain, url: t.url!, domain, favIconUrl: t.favIconUrl || "" };
          });
        const filtered = q
          ? allWeb.filter((t) => t.title.toLowerCase().includes(q) || t.url.toLowerCase().includes(q))
          : allWeb;
        setMentionQuery(q);
        setMentionAllTabs(allWeb);
        setMentionTabs(filtered.slice(0, 20));
        setMentionIndex(0);
      } catch {
        setMentionQuery(q);
        setMentionAllTabs([]);
        setMentionTabs([]);
        setMentionIndex(0);
      }
    } else {
      setMentionTabs(null);
      setMentionQuery("");
    }
  };

  type MentionOption = { kind: "all"; tabs: TabContext[] } | { kind: "tab"; tab: TabContext };
  const showMentionAll = mentionAllTabs.length > 1 && (mentionQuery === "" || "all".startsWith(mentionQuery));
  const mentionOptions: MentionOption[] =
    mentionTabs !== null
      ? [
          ...(showMentionAll ? [{ kind: "all" as const, tabs: mentionAllTabs }] : []),
          ...mentionTabs.map((tab) => ({ kind: "tab" as const, tab })),
        ]
      : [];

  const selectMentionOption = (opt: MentionOption) => {
    if (opt.kind === "all") {
      if (activeTab && opt.tabs.some((t) => t.url === activeTab.url)) {
        setIncludeTabContext(true);
      }
      setMentionedTabs((prev) => {
        const existing = new Set(prev.map((x) => x.url));
        const toAdd = opt.tabs.filter((t) => !existing.has(t.url) && t.url !== activeTab?.url);
        return [...prev, ...toAdd];
      });
    } else if (opt.tab.url === activeTab?.url) {
      setIncludeTabContext(true);
    } else {
      if (!mentionedTabs.some((x) => x.url === opt.tab.url)) {
        setMentionedTabs((prev) => [...prev, opt.tab]);
      }
    }
    setPrompt((p) => p.replace(/(^|\s)@[^\s]*$/, "$1"));
    setMentionTabs(null);
    setMentionQuery("");
    setMentionIndex(0);
    inputRef.current?.focus();
  };

  const savedSessions = Object.entries(chatHistory)
    .map(([id, val]) => ({
      id,
      title: val.title || "Untitled chat",
      pinned: Boolean(val.pinned),
      updatedAt: val.updatedAt || 0,
      count: (val.messages || []).length,
    }))
    .filter((e) => e.count > 0)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
    .slice(0, 25);

  const openSessionMenu = useCallback(() => {
    const activeIdx = localChatKey ? savedSessions.findIndex((s) => s.id === localChatKey) : -1;
    setSessionIndex(activeIdx >= 0 ? activeIdx : 0);
    setMentionTabs(null);
    setSlashQuery(null);
    setSessionMenuOpen(true);
  }, [localChatKey, savedSessions]);

  useEffect(() => {
    if (!sessionMenuOpen || !sessionListRef.current) return;
    const item = sessionListRef.current.children[sessionIndex] as HTMLElement | undefined;
    item?.scrollIntoView({ block: "nearest" });
  }, [sessionMenuOpen, sessionIndex]);

  const blockedRule = activeTab?.url
    ? findMatchingBlockRule(activeTab.url, settings.blockedWebsites)
    : null;
  const isSiteBlocked = Boolean(blockedRule);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      const sc = settings.shortcuts;
      if (isSiteBlocked) {
        if (matchesShortcut(e, sc.openFullPage)) {
          e.preventDefault();
          e.stopPropagation();
          chrome.runtime.sendMessage({ type: "open_fullpage", settingsTab: "blocked" });
          window.close();
        }
        return;
      }
      if (matchesShortcut(e, sc.switchConversation)) {
        e.preventDefault();
        e.stopPropagation();
        if (sessionMenuOpen) {
          setSessionMenuOpen(false);
          inputRef.current?.focus();
        } else {
          openSessionMenu();
        }
        return;
      }
      if (matchesShortcut(e, sc.newChat)) {
        e.preventDefault();
        e.stopPropagation();
        setSessionMenuOpen(false);
        resetViewToNewChat(true);
        setTimeout(() => inputRef.current?.focus(), 0);
        return;
      }
      if (matchesShortcut(e, sc.openFullPage)) {
        e.preventDefault();
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: "open_fullpage", chatKey: localChatKey || "" });
        window.close();
        return;
      }
      if (matchesShortcut(e, sc.capture)) {
        e.preventDefault();
        e.stopPropagation();
        setIsCapturing((prev) => {
          const next = !prev;
          chrome.runtime.sendMessage({ type: next ? "start_capture" : "cancel_capture" });
          return next;
        });
        return;
      }

      if (!sessionMenuOpen) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setSessionMenuOpen(false);
        inputRef.current?.focus();
        return;
      }
      if (savedSessions.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setSessionIndex((i) => (i + 1) % savedSessions.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setSessionIndex((i) => (i - 1 + savedSessions.length) % savedSessions.length);
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        const chosen = savedSessions[sessionIndex] || savedSessions[0];
        if (chosen) {
          loadChatByKey(chosen.id, undefined, true);
        }
        setSessionMenuOpen(false);
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown, true);
    return () => window.removeEventListener("keydown", onGlobalKeyDown, true);
  }, [
    isSiteBlocked,
    loadChatByKey,
    localChatKey,
    openSessionMenu,
    resetViewToNewChat,
    savedSessions,
    sessionIndex,
    sessionMenuOpen,
    settings.shortcuts,
  ]);

  if (isSiteBlocked) {
    return (
      <div className="app">
        <header className="topbar">
          <div className="session-picker-wrap">
            <span className="session-title" style={{ paddingLeft: 6, color: "var(--text-secondary)", fontSize: 13 }}>
              Chat
            </span>
          </div>
          <div className="topbar-actions">
            <button
              className="icon-btn"
              type="button"
              title="Open full page"
              onClick={() => {
                chrome.runtime.sendMessage({ type: "open_fullpage", settingsTab: "blocked" });
                window.close();
              }}
            >
              <ExpandIcon />
            </button>
            <button
              className="icon-btn"
              type="button"
              title="Close panel"
              onClick={() => {
                chrome.runtime.sendMessage({ type: "close_side_panel" }, () => {
                  void chrome.runtime.lastError;
                });
              }}
            >
              <CloseIcon />
            </button>
          </div>
        </header>

        <main className="chat-canvas">
          <div className="blocked-screen">
            <ShieldOffIcon className="blocked-shield-icon" />
            <div className="blocked-screen-title">Blocked on {activeTab?.domain || "this website"}</div>
            <div className="blocked-screen-sub">
              AI Side Chat, CLI tools, Screen Capture, and Text Selection AI are completely disabled on this site.
            </div>
            {blockedRule && <div className="blocked-rule-badge">Rule: {blockedRule}</div>}
            <button
              type="button"
              className="blocked-manage-btn"
              onClick={() => {
                chrome.runtime.sendMessage({ type: "open_fullpage", settingsTab: "blocked" });
                window.close();
              }}
            >
              Manage Blocked Sites
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="session-picker-wrap">
          <button
            className="session-btn"
            type="button"
            title="Switch chat session"
            onClick={(e) => {
              e.stopPropagation();
              if (sessionMenuOpen) {
                setSessionMenuOpen(false);
              } else {
                openSessionMenu();
              }
            }}
          >
            {runningKeys.some((k) => k !== localChatKey) && (
              <span className="session-running-dot" title="Another tab's chat is running in the background" />
            )}
            <span className="session-title">{sessionTitle}</span>
            <ChevronDownIcon />
          </button>

          {sessionMenuOpen && (
            <div className="dropdown-menu" role="menu" onClick={(e) => e.stopPropagation()}>
              <div className="dropdown-header">Recent chats</div>
              <div ref={sessionListRef} className="dropdown-list">
                {savedSessions.length === 0 ? (
                  <div className="dropdown-empty">No recent chats yet</div>
                ) : (
                  savedSessions.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`dropdown-item ${s.id === localChatKey ? "active" : ""} ${idx === sessionIndex ? "highlighted" : ""}`}
                      onMouseEnter={() => setSessionIndex(idx)}
                      onClick={() => {
                        loadChatByKey(s.id, undefined, true);
                        setSessionMenuOpen(false);
                        inputRef.current?.focus();
                      }}
                    >
                      <span>{s.title}</span>
                      <span className="dropdown-item-right">
                        {runningKeys.includes(s.id) && <span className="session-running-dot" title="Running" />}
                        {s.pinned && <PinIcon className="pin-indicator" />}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="topbar-actions">
          <button className="icon-btn" type="button" title="New chat" onClick={startNewChat}>
            <ComposeIcon />
          </button>
          <button
            className="icon-btn"
            type="button"
            title="Open full page"
            onClick={() => {
              chrome.runtime.sendMessage({ type: "open_fullpage", chatKey: localChatKey || "" });
              window.close();
            }}
          >
            <ExpandIcon />
          </button>
          <button
            className="icon-btn"
            type="button"
            title="Close panel"
            onClick={() => {
              chrome.runtime.sendMessage({ type: "close_side_panel" }, () => {
                void chrome.runtime.lastError;
              });
            }}
          >
            <CloseIcon />
          </button>
        </div>
      </header>

      <main ref={canvasRef} className="chat-canvas">
        {messages.length === 0 && !liveWork && streamingText === null ? (
          <div className="empty-state">
            <div className="watermark" aria-hidden="true">
              <img src="/icon.svg" alt="" style={{ width: 48, height: 48, opacity: 0.55 }} />
            </div>
            {hostStatus.error && <div className="connection-banner">{hostStatus.error}</div>}
          </div>
        ) : (
          <ChatMessages
            messages={messages}
            liveWork={liveWork}
            streamingText={streamingText}
            isStreaming={isStreaming}
            onPreviewImage={openImagePreview}
            onRegenerate={handleRegenerate}
            onEditMessage={handleEditMessage}
            isTabOpen={isTabOpen}
            onFocusTab={focusTab}
          />
        )}
      </main>

      <footer className="composer-wrap">
        <div className={`composer-card ${isStreaming ? "is-loading" : ""}`}>
          {slashQuery !== null && (
            <div className="dropdown-menu slash-menu" role="listbox" onClick={(e) => e.stopPropagation()}>
              <div className="dropdown-header">Quick Prompts</div>
              <div className="dropdown-list">
                {slashMatches.length === 0 ? (
                  <div className="dropdown-empty">No matching quick prompts</div>
                ) : (
                  slashMatches.map((qp, idx) => (
                    <button
                      key={qp.id}
                      type="button"
                      className={`dropdown-item slash-item ${idx === slashIndex ? "active" : ""}`}
                      onMouseEnter={() => setSlashIndex(idx)}
                      onClick={() => {
                        setActiveQuickPrompt(qp);
                        setPrompt("");
                        setSlashQuery(null);
                        inputRef.current?.focus();
                      }}
                    >
                      <span className="slash-item-title">/{qp.label}</span>
                      <span className="slash-item-desc">{qp.prompt}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {mentionTabs !== null && (
            <div className="dropdown-menu mention-menu" role="listbox" onClick={(e) => e.stopPropagation()}>
              <div className="dropdown-header">Attach Open Tabs</div>
              <div className="dropdown-list">
                {mentionOptions.length === 0 ? (
                  <div className="dropdown-empty">No matching open tabs</div>
                ) : (
                  mentionOptions.map((opt, idx) =>
                    opt.kind === "all" ? (
                      <button
                        key="__all__"
                        type="button"
                        className={`dropdown-item mention-item ${idx === mentionIndex ? "active" : ""}`}
                        onMouseEnter={() => setMentionIndex(idx)}
                        onClick={() => selectMentionOption(opt)}
                      >
                        <div className="mention-text">
                          <div className="mention-title" style={{ color: "var(--brand-primary)", fontWeight: 600 }}>
                            @all — All Open Tabs ({opt.tabs.length})
                          </div>
                          <div className="mention-domain">Attach every open tab in this window</div>
                        </div>
                      </button>
                    ) : (
                      <button
                        key={opt.tab.url}
                        type="button"
                        className={`dropdown-item mention-item ${idx === mentionIndex ? "active" : ""}`}
                        onMouseEnter={() => setMentionIndex(idx)}
                        onClick={() => selectMentionOption(opt)}
                      >
                        {opt.tab.favIconUrl && <img className="mention-favicon" src={opt.tab.favIconUrl} alt="" />}
                        <div className="mention-text">
                          <div className="mention-title">{opt.tab.title}</div>
                          <div className="mention-domain">{opt.tab.domain}</div>
                        </div>
                      </button>
                    )
                  )
                )}
              </div>
            </div>
          )}

          <div className="context-row">
            {activeTab && includeTabContext && (
              <div className="tab-pill" title={activeTab.title}>
                {activeTab.favIconUrl && <img className="tab-favicon" src={activeTab.favIconUrl} alt="" />}
                <span className="tab-title">{activeTab.title}</span>
                <button className="pill-close" type="button" title="Exclude active tab" onClick={() => setIncludeTabContext(false)}>
                  ×
                </button>
              </div>
            )}
            {activeTab && !includeTabContext && (
              <button className="reattach-pill" type="button" onClick={() => setIncludeTabContext(true)}>
                + Attach active tab
              </button>
            )}
            {mentionedTabs.map((t, i) => (
              <div key={t.url} className="tab-pill" title={t.title}>
                {t.favIconUrl && <img className="tab-favicon" src={t.favIconUrl} alt="" />}
                <span className="tab-title">{t.title}</span>
                <button
                  className="pill-close"
                  type="button"
                  title="Remove tab"
                  onClick={() => setMentionedTabs((p) => p.filter((_, idx) => idx !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            {selectedQuote && (
              <div className="quote-chip" title={selectedQuote}>
                <span className="quote-text">“{selectedQuote}”</span>
                <button className="pill-close" type="button" onClick={() => setSelectedQuote(null)}>×</button>
              </div>
            )}
            {attachments.length > 0 && (
              <div className="attachment-chips">
                {attachments.map((att, i) => (
                  <div
                    key={`${att.name}-${i}`}
                    className="attach-chip"
                    style={att.previewUrl ? { cursor: "zoom-in" } : undefined}
                    onClick={() => att.previewUrl && openImagePreview(att.previewUrl, att.name)}
                  >
                    {att.previewUrl && <img className="attach-thumb" src={att.previewUrl} alt="" />}
                    <span>{att.displayName || att.name}</span>
                    <button
                      className="pill-close"
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAttachments((p) => p.filter((_, idx) => idx !== i));
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {activeQuickPrompt && (
            <div className="slash-active-row">
              <div className="slash-active-left">
                <span className="slash-active-tag">/{activeQuickPrompt.label}</span>
                <span className="slash-active-hint">{activeQuickPrompt.prompt}</span>
              </div>
              <button className="pill-close" type="button" title="Remove quick prompt" onClick={() => setActiveQuickPrompt(null)}>
                ×
              </button>
            </div>
          )}

          <textarea
            ref={inputRef}
            className="prompt-input"
            rows={1}
            placeholder={activeQuickPrompt ? "Add extra instructions (optional)..." : "Give Chat a task or ask anything, / for prompts, @ for tabs..."}
            value={prompt}
            onChange={(e) => { void handlePromptChange(e.target.value); }}
            onKeyDown={(e) => {
              if (slashQuery !== null && slashMatches.length > 0) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSlashIndex((i) => (i + 1) % slashMatches.length);
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSlashIndex((i) => (i - 1 + slashMatches.length) % slashMatches.length);
                  return;
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  const chosen = slashMatches[slashIndex] || slashMatches[0];
                  if (chosen) {
                    setActiveQuickPrompt(chosen);
                    setPrompt("");
                    setSlashQuery(null);
                  }
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setSlashQuery(null);
                  return;
                }
              }
              if (mentionTabs !== null) {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setMentionTabs(null);
                  setMentionQuery("");
                  return;
                }
                if (mentionOptions.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setMentionIndex((i) => (i + 1) % mentionOptions.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setMentionIndex((i) => (i - 1 + mentionOptions.length) % mentionOptions.length);
                    return;
                  }
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    const chosen = mentionOptions[mentionIndex] || mentionOptions[0];
                    if (chosen) selectMentionOption(chosen);
                    return;
                  }
                }
              }
              if (e.key === "Backspace" && !prompt && activeQuickPrompt) {
                setActiveQuickPrompt(null);
                return;
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendCurrentPrompt();
              }
            }}
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              const imgs: File[] = [];
              for (const item of Array.from(items)) {
                if (item.kind === "file" && item.type.startsWith("image/")) {
                  const f = item.getAsFile();
                  if (f) {
                    const ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg");
                    imgs.push(new File([f], `pasted-${Date.now()}.${ext}`, { type: f.type }));
                  }
                }
              }
              if (imgs.length > 0) {
                e.preventDefault();
                handleFiles(imgs);
              }
            }}
          />

          <div className="composer-toolbar">
            <div className="toolbar-left">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) handleFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <button className="circle-btn" type="button" title="Attach file" onClick={() => fileInputRef.current?.click()}>
                <PlusIcon />
              </button>
              <button
                className={`circle-btn ${isCapturing ? "active" : ""}`}
                type="button"
                title={isCapturing ? "Cancel capture (Esc)" : "Capture & annotate area"}
                onClick={() => {
                  if (isCapturing) {
                    setIsCapturing(false);
                    chrome.runtime.sendMessage({ type: "cancel_capture" });
                  } else {
                    setIsCapturing(true);
                    chrome.runtime.sendMessage({ type: "start_capture" });
                  }
                }}
              >
                <CaptureIcon />
              </button>
            </div>

            <div className="toolbar-right">
              <ModelEffortPicker
                models={models}
                selectedModel={selectedModel}
                selectedEffort={selectedEffort}
                onSelectModel={handleSelectModel}
                onSelectEffort={handleSelectEffort}
                totalTokens={totalTokens}
                showContextRing
              />

              <button
                className="send-btn"
                type="button"
                title={isStreaming ? "Stop" : "Send message"}
                disabled={!isStreaming && ((!prompt.trim() && !activeQuickPrompt) || !hostStatus.connected)}
                onClick={sendCurrentPrompt}
              >
                {isStreaming ? <StopIcon /> : <SendIcon />}
              </button>
            </div>
          </div>
        </div>
      </footer>

      <ImageLightbox
        src={fallbackPreview?.src || null}
        name={fallbackPreview?.name}
        onClose={() => setFallbackPreview(null)}
      />

      {toast && (
        <div className="ardia-toast" role="alert">
          <span>{toast}</span>
          <button className="ardia-toast-close" type="button" title="Dismiss" onClick={() => setToast(null)}>
            ×
          </button>
        </div>
      )}
    </div>
  );
};
