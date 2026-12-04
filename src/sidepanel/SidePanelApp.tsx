import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  applyTheme,
  DEFAULT_QUICK_PROMPTS,
  DEFAULT_SETTINGS,
  HOST_NAME,
  migrateDefaultQuickPrompts,
} from "../shared/constants";
import { createTextStreamer, type TextStreamer } from "../shared/stream";
import type {
  AppSettings,
  AttachmentItem,
  ChatEntry,
  ChatMessage,
  HostStatus,
  ModelInfo,
  QuickPrompt,
  TabContext,
  WorkStep,
} from "../shared/types";
import { ChatMessages } from "../components/ChatMessages";
import {
  CaptureIcon,
  ChevronDownIcon,
  ComposeIcon,
  ExpandIcon,
  PinIcon,
  PlusIcon,
  SendIcon,
  StopIcon,
} from "../components/Icons";
import { ModelEffortPicker } from "../components/ModelEffortPicker";
import { ImageLightbox } from "../components/ImageLightbox";

export const SidePanelApp: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [quickPrompts, setQuickPrompts] = useState<QuickPrompt[]>(DEFAULT_QUICK_PROMPTS);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [selectedEffort, setSelectedEffort] = useState("");
  const [hostStatus, setHostStatus] = useState<HostStatus>({
    connected: false,
    opencodeAvailable: false,
    ardiaAvailable: false,
    error: null,
  });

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

  const portRef = useRef<chrome.runtime.Port | null>(null);
  const streamerRef = useRef<TextStreamer | null>(null);
  const accTextRef = useRef("");
  const workRef = useRef<{ startedAt: number; steps: WorkStep[]; timer: number | null } | null>(null);
  const canvasRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      }> = {}
    ) => {
      const cur = stateRef.current;
      const key = override.key !== undefined ? override.key : cur.localChatKey;
      if (!key) return;
      chrome.storage.local.get(["chatHistory", "tabSessions"], (res) => {
        const hist: Record<string, ChatEntry> = { ...((res.chatHistory as Record<string, ChatEntry>) || {}) };
        const tabs: Record<string, string> = { ...((res.tabSessions as Record<string, string>) || {}) };
        if (override.migrateFrom && override.migrateFrom !== key && hist[override.migrateFrom]) {
          delete hist[override.migrateFrom];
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
        if (cur.activeTab?.id) {
          tabs[String(cur.activeTab.id)] = key;
        }
        setChatHistory(hist);
        chrome.storage.local.set({ chatHistory: hist, tabSessions: tabs, lastChatKey: key });
      });
    },
    []
  );

  const loadChatByKey = useCallback((key: string, histSource?: Record<string, ChatEntry>) => {
    const apply = (hist: Record<string, ChatEntry>) => {
      const entry = hist[key];
      if (!entry) return;
      setLocalChatKey(key);
      setSessionId(entry.sessionId || (key.startsWith("local-") ? null : key));
      setNeedsFork(Boolean(entry.needsFork));
      setSessionTitle(entry.title || "Untitled chat");
      setMessages(Array.isArray(entry.messages) ? entry.messages.slice() : []);
      setTotalTokens(entry.totalTokens || 0);
      setTimeout(scrollToBottom, 20);
    };
    if (histSource) {
      apply(histSource);
    } else {
      chrome.storage.local.get(["chatHistory"], (res) => {
        const hist = (res.chatHistory as Record<string, ChatEntry>) || {};
        setChatHistory(hist);
        apply(hist);
      });
    }
  }, [scrollToBottom]);

  const finishWork = useCallback((cancelled = false) => {
    const w = workRef.current;
    if (!w) return null;
    if (w.timer !== null) clearInterval(w.timer);
    workRef.current = null;
    setLiveWork(null);
    const secs = Math.max(1, Math.round((Date.now() - w.startedAt) / 1000));
    let summary = "";
    if (w.steps.length === 0 && !cancelled) {
      if (secs > 1) summary = `Thought for ${secs}s`;
    } else {
      const stepText = w.steps.length > 0 ? ` · ${w.steps.length} ${w.steps.length === 1 ? "step" : "steps"}` : "";
      summary = cancelled ? `Stopped after ${secs}s${stepText}` : `Worked for ${secs}s${stepText}`;
    }
    return summary ? { summary, steps: w.steps.slice() } : null;
  }, []);

  const refreshActiveTab = useCallback(async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url || tab.url.startsWith("chrome://") || tab.url.startsWith("ardia://")) {
        setActiveTab(null);
        return null;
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
      return info;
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

    const onTabActivated = () => { void refreshActiveTab(); };
    const onTabUpdated = (_tabId: number, info: chrome.tabs.TabChangeInfo) => {
      if (info.status === "complete" || info.title || info.url) void refreshActiveTab();
    };
    chrome.tabs.onActivated.addListener(onTabActivated);
    chrome.tabs.onUpdated.addListener(onTabUpdated);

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
        loadChatByKey(msg.chatKey);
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
        const next = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue as Partial<AppSettings>) };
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
        setChatHistory(changes.chatHistory.newValue as Record<string, ChatEntry>);
      }
    };
    chrome.storage.onChanged.addListener(onStorageChanged);

    // Connect Native Messaging
    let port: chrome.runtime.Port | null = null;
    try {
      port = chrome.runtime.connectNative(HOST_NAME);
      portRef.current = port;
      setHostStatus((s) => ({ ...s, connected: true, error: null }));

      port.onMessage.addListener((msg) => {
        switch (msg.type) {
          case "pong":
            setHostStatus((s) => ({
              ...s,
              opencodeAvailable: Boolean(msg.opencodeAvailable),
              ardiaAvailable: Boolean(msg.ardiaAvailable),
              error: msg.opencodeAvailable ? null : "OpenCode CLI not found at ~/.opencode/bin/opencode.",
            }));
            break;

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

          case "session":
            if (msg.sessionId) {
              const oldKey = stateRef.current.localChatKey;
              setSessionId(msg.sessionId);
              setNeedsFork(false);
              setLocalChatKey(msg.sessionId);
              persistChat({ key: msg.sessionId, migrateFrom: oldKey, sessionId: msg.sessionId, needsFork: false });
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
            if (workRef.current) {
              workRef.current.steps.push(step);
              const secs = Math.max(1, Math.round((Date.now() - workRef.current.startedAt) / 1000));
              setLiveWork({ summary: `Working · ${secs}s · ${step.name}`, steps: workRef.current.steps.slice() });
            }
            break;
          }

          case "usage":
            if (msg.totalTokens) {
              setTotalTokens(msg.totalTokens);
              persistChat({ totalTokens: msg.totalTokens });
            }
            break;

          case "delta":
            if (!streamerRef.current) {
              accTextRef.current = "";
              setStreamingText("");
              streamerRef.current = createTextStreamer(
                (partial) => setStreamingText(partial),
                scrollToBottom
              );
            }
            accTextRef.current += msg.text || "";
            streamerRef.current.push(msg.text || "");
            break;

          case "done": {
            streamerRef.current?.flush();
            streamerRef.current = null;
            const workMeta = finishWork(false);
            const finalReply = accTextRef.current;
            accTextRef.current = "";
            setStreamingText(null);
            setIsStreaming(false);

            const sid = msg.sessionId || stateRef.current.sessionId;
            if (finalReply) {
              const nextMsgs: ChatMessage[] = [
                ...stateRef.current.messages,
                { role: "assistant", text: finalReply, workMeta },
              ];
              setMessages(nextMsgs);
              persistChat({ key: sid || stateRef.current.localChatKey, sessionId: sid, messages: nextMsgs });
            }
            if (
              stateRef.current.settings.notifyWhenDone &&
              (!document.hasFocus() || document.visibilityState !== "visible") &&
              chrome.notifications
            ) {
              const preview = (finalReply || "Task completed.").replace(/[#*`>_]/g, "").replace(/\s+/g, " ").trim().slice(0, 140);
              chrome.notifications.create(`ardia-done-${Date.now()}`, {
                type: "basic",
                iconUrl: chrome.runtime.getURL("icon.png"),
                title: stateRef.current.sessionTitle !== "New chat" ? stateRef.current.sessionTitle : "Ardia Chat",
                message: preview || "OpenCode finished your task.",
              });
            }
            break;
          }

          case "aborted": {
            streamerRef.current?.flush();
            streamerRef.current = null;
            const workMeta = finishWork(true);
            const partial = accTextRef.current;
            accTextRef.current = "";
            setStreamingText(null);
            setIsStreaming(false);
            if (partial) {
              const nextMsgs: ChatMessage[] = [...stateRef.current.messages, { role: "assistant", text: partial, workMeta }];
              setMessages(nextMsgs);
              persistChat({ messages: nextMsgs });
            }
            break;
          }

          case "error": {
            streamerRef.current = null;
            finishWork(true);
            setStreamingText(null);
            setIsStreaming(false);
            const nextMsgs: ChatMessage[] = [
              ...stateRef.current.messages,
              { role: "assistant", text: `Error: ${msg.message || "Unknown error"}` },
            ];
            setMessages(nextMsgs);
            persistChat({ messages: nextMsgs });
            break;
          }
        }
      });

      port.onDisconnect.addListener(() => {
        const err = chrome.runtime.lastError?.message || "Native host disconnected.";
        portRef.current = null;
        setIsStreaming(false);
        setHostStatus((s) => ({ ...s, connected: false, error: `OpenCode host offline: ${err}\nRun host/install.sh and reload.` }));
      });

      port.postMessage({ type: "ping" });
      port.postMessage({ type: "list_models" });
    } catch (err) {
      setHostStatus((s) => ({ ...s, connected: false, error: `Failed to connect: ${(err as Error).message}` }));
    }

    // Hydrate storage
    chrome.storage.local.get(
      ["settings", "quickPrompts", "selectedModel", "selectedEffort", "chatHistory", "tabSessions", "lastChatKey", "pendingSelection", "pendingChatKey"],
      async (res) => {
        const mergedSettings: AppSettings = { ...DEFAULT_SETTINGS, ...((res.settings as Partial<AppSettings>) || {}) };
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
        setChatHistory(hist);
        const tab = await refreshActiveTab();
        const tabKey = tab?.id ? ((res.tabSessions as Record<string, string>) || {})[String(tab.id)] : null;
        const restoreKey = (res.pendingChatKey as string) || tabKey || (res.lastChatKey as string);
        if (res.pendingChatKey) chrome.storage.local.remove("pendingChatKey");
        if (restoreKey && hist[restoreKey]) {
          loadChatByKey(restoreKey, hist);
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
      chrome.runtime.onMessage.removeListener(onRuntimeMsg);
      chrome.storage.onChanged.removeListener(onStorageChanged);
      port?.disconnect();
    };
  }, [finishWork, loadChatByKey, persistChat, refreshActiveTab, scrollToBottom, showToast]);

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
    setSessionId(null);
    setNeedsFork(false);
    setLocalChatKey(null);
    setSessionTitle("New chat");
    setMessages([]);
    setTotalTokens(0);
    setStreamingText(null);
    if (activeTab?.id) {
      chrome.storage.local.get(["tabSessions"], (res) => {
        const tabs = { ...((res.tabSessions as Record<string, string>) || {}) };
        delete tabs[String(activeTab.id)];
        chrome.storage.local.set({ tabSessions: tabs, lastChatKey: null });
      });
    }
  };

  const dispatchToHost = (
    apiPrompt: string,
    opts: {
      tabContext: TabContext | null;
      extraTabs: TabContext[];
      selectedQuote?: string;
      files?: AttachmentItem[];
    }
  ) => {
    if (!portRef.current) return;
    setIsStreaming(true);
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (!workRef.current) return;
      const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const latest = workRef.current.steps[workRef.current.steps.length - 1];
      setLiveWork({
        summary: latest ? `Working · ${secs}s · ${latest.name}` : `Working · ${secs}s`,
        steps: workRef.current.steps.slice(),
      });
    }, 500);
    workRef.current = { startedAt, steps: [], timer };
    setLiveWork({ summary: "Working · 0s", steps: [] });

    const modelWithEffort = selectedModel && selectedEffort ? `${selectedModel}#${selectedEffort}` : selectedModel;
    portRef.current.postMessage({
      type: "send_message",
      sessionId,
      fork: Boolean(needsFork && sessionId),
      model: modelWithEffort,
      prompt: apiPrompt,
      files: opts.files || [],
      tabContext: opts.tabContext,
      selectedQuote: opts.selectedQuote || "",
      extraTabs: opts.extraTabs,
      autoApprove: true,
      agent: settings.agent,
      cwd: settings.cwd,
    });
    setTimeout(scrollToBottom, 20);
  };

  const handleRegenerate = (assistantIdx: number) => {
    if (isStreaming || !portRef.current) return;
    // Find the preceding user message
    let userIdx = assistantIdx - 1;
    while (userIdx >= 0 && messages[userIdx].role !== "user") userIdx--;
    if (userIdx < 0) return;
    const userMsg = messages[userIdx];
    const trimmedMsgs = messages.slice(0, userIdx + 1);
    setMessages(trimmedMsgs);
    persistChat({ messages: trimmedMsgs });
    dispatchToHost(userMsg.text, {
      tabContext: userMsg.tabContext || null,
      extraTabs: userMsg.extraTabs || [],
    });
  };

  const handleEditMessage = (userIdx: number, newText: string) => {
    if (isStreaming || !portRef.current) return;
    const oldMsg = messages[userIdx];
    if (!oldMsg || oldMsg.role !== "user") return;
    const updatedUser: ChatMessage = { ...oldMsg, text: newText };
    const trimmedMsgs = [...messages.slice(0, userIdx), updatedUser];
    setMessages(trimmedMsgs);
    persistChat({ messages: trimmedMsgs });
    dispatchToHost(newText, {
      tabContext: updatedUser.tabContext || null,
      extraTabs: updatedUser.extraTabs || [],
    });
  };

  const sendCurrentPrompt = () => {
    if (isStreaming) {
      portRef.current?.postMessage({ type: "abort" });
      return;
    }
    const trimmed = prompt.trim();
    if ((!trimmed && !activeQuickPrompt) || !portRef.current) return;

    const apiPrompt = activeQuickPrompt
      ? trimmed
        ? `${activeQuickPrompt.prompt}\n\n${trimmed}`
        : activeQuickPrompt.prompt
      : trimmed;

    const chatKey = localChatKey || sessionId || `local-${Date.now()}`;
    const nextTitle =
      !sessionId && sessionTitle === "New chat"
        ? apiPrompt.replace(/\n/g, " ").slice(0, 32) + (apiPrompt.length > 32 ? "…" : "")
        : sessionTitle;

    const userMsg: ChatMessage = {
      role: "user",
      text: apiPrompt,
      tabContext: includeTabContext && activeTab ? { ...activeTab } : null,
      extraTabs: mentionedTabs.slice(),
      attachments: attachments.map((a) => ({ name: a.name, displayName: a.displayName, mime: a.mime, previewUrl: a.previewUrl })),
    };
    const nextMsgs = [...messages, userMsg];

    setLocalChatKey(chatKey);
    setSessionTitle(nextTitle);
    setMessages(nextMsgs);
    persistChat({ key: chatKey, title: nextTitle, messages: nextMsgs });

    const filesToSend = attachments.slice();
    const extraTabsToSend = mentionedTabs.slice();
    const quoteToSend = selectedQuote || "";

    setPrompt("");
    setActiveQuickPrompt(null);
    setSlashQuery(null);
    setAttachments([]);
    setMentionedTabs([]);
    setSelectedQuote(null);
    if (inputRef.current) inputRef.current.style.height = "auto";

    dispatchToHost(apiPrompt, {
      tabContext: includeTabContext ? activeTab : null,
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
          .filter((t) => t.url && !t.url.startsWith("chrome://") && !t.url.startsWith("ardia://") && !t.url.startsWith("chrome-extension://"))
          .map((t) => {
            let domain = "";
            try { domain = new URL(t.url!).hostname.replace(/^www\./, ""); } catch {}
            return { title: t.title || domain, url: t.url!, domain, favIconUrl: t.favIconUrl || "" };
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
              setSessionMenuOpen((v) => !v);
            }}
          >
            <span className="session-title">{sessionTitle}</span>
            <ChevronDownIcon />
          </button>

          {sessionMenuOpen && (
            <div className="dropdown-menu" role="menu" onClick={(e) => e.stopPropagation()}>
              <div className="dropdown-header">Recent chats</div>
              <div className="dropdown-list">
                {savedSessions.length === 0 ? (
                  <div className="dropdown-empty">No recent chats yet</div>
                ) : (
                  savedSessions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`dropdown-item ${s.id === localChatKey ? "active" : ""}`}
                      onClick={() => {
                        loadChatByKey(s.id);
                        setSessionMenuOpen(false);
                      }}
                    >
                      <span>{s.title}</span>
                      {s.pinned && <PinIcon className="pin-indicator" />}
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
            placeholder={activeQuickPrompt ? "Add extra instructions (optional)..." : "Give Ardia a task or ask anything, / for prompts, @ for tabs..."}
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
