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
import { findBlockedTokenInText, isUrlBlocked } from "../shared/siteBlock";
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
  WorkStep,
} from "../shared/types";
import { ChatMessages } from "../components/ChatMessages";
import {
  ComposeIcon,
  GearIcon,
  PinIcon,
  PlusIcon,
  SendIcon,
  SidebarToggleIcon,
  StopIcon,
} from "../components/Icons";
import { ModelEffortPicker } from "../components/ModelEffortPicker";
import { ImageLightbox } from "../components/ImageLightbox";
import { SettingsModal } from "../components/SettingsModal";

export const FullPageApp: React.FC = () => {
  const { isTabOpen, focusTab } = useOpenTabs();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [quickPrompts, setQuickPrompts] = useState<QuickPrompt[]>(DEFAULT_QUICK_PROMPTS);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [selectedEffort, setSelectedEffort] = useState("");
  const [connected, setConnected] = useState(true);
  const [hostStatus, setHostStatus] = useState<HostStatus>({
    connected: true,
    opencodeAvailable: false,
    ardiaAvailable: false,
    browserGroup: "non-ardia",
    browserToolsAvailable: false,
    error: null,
  });
  const browserGroupRef = useRef<"ardia" | "non-ardia">("non-ardia");

  const [chatHistory, setChatHistory] = useState<Record<string, ChatEntry>>({});
  const [currentKey, setCurrentKey] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [needsFork, setNeedsFork] = useState(false);
  const [chatTitle, setChatTitle] = useState("New chat");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [totalTokens, setTotalTokens] = useState(0);

  const [historyQuery, setHistoryQuery] = useState("");
  const [openRowMenu, setOpenRowMenu] = useState<string | null>(null);
  const [refsOpen, setRefsOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<"general" | "ai" | "shortcuts" | "blocked">("general");
  const [previewImg, setPreviewImg] = useState<{ src: string; name: string } | null>(null);

  const [prompt, setPrompt] = useState("");
  const [activeQuickPrompt, setActiveQuickPrompt] = useState<QuickPrompt | null>(null);
  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [liveWork, setLiveWork] = useState<{ summary: string; steps: WorkStep[] } | null>(null);

  const activeTurnIdRef = useRef<string | null>(null);
  const endActiveTurn = useCallback(() => {
    const tid = activeTurnIdRef.current;
    if (tid) {
      activeTurnIdRef.current = null;
      chrome.runtime.sendMessage({ type: "agent_turn_end", turnId: tid }, () => { void chrome.runtime.lastError; });
    }
  }, []);

  useEffect(() => {
    if (!isStreaming) endActiveTurn();
  }, [isStreaming, endActiveTurn]);

  useEffect(() => () => endActiveTurn(), [endActiveTurn]);

  const portRef = useRef<chrome.runtime.Port | null>(null);
  const streamerRef = useRef<TextStreamer | null>(null);
  const accTextRef = useRef("");
  const workRef = useRef<{ startedAt: number; steps: WorkStep[]; timer: number | null } | null>(null);
  const canvasRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const stateRef = useRef({ currentKey, sessionId, needsFork, chatTitle, messages, totalTokens, chatHistory, settings });
  stateRef.current = { currentKey, sessionId, needsFork, chatTitle, messages, totalTokens, chatHistory, settings };

  const scrollToBottom = useCallback(() => {
    if (canvasRef.current) canvasRef.current.scrollTop = canvasRef.current.scrollHeight;
  }, []);

  const persist = useCallback(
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
      const key = override.key !== undefined ? override.key : cur.currentKey;
      if (!key) return;
      const nextHist = { ...cur.chatHistory };
      if (override.migrateFrom && override.migrateFrom !== key) {
        delete nextHist[override.migrateFrom];
      }
      nextHist[key] = {
        sessionId: override.sessionId !== undefined ? override.sessionId : cur.sessionId,
        needsFork: override.needsFork !== undefined ? override.needsFork : cur.needsFork,
        pinned: nextHist[key]?.pinned,
        title: override.title !== undefined ? override.title : cur.chatTitle,
        messages: override.messages !== undefined ? override.messages : cur.messages,
        totalTokens: override.totalTokens !== undefined ? override.totalTokens : cur.totalTokens,
        updatedAt: Date.now(),
      };
      setChatHistory(nextHist);
      chrome.storage.local.set({ chatHistory: nextHist, lastChatKey: key });
    },
    []
  );

  const finishWork = useCallback((cancelled = false) => {
    const w = workRef.current;
    if (!w) return null;
    if (w.timer !== null) clearInterval(w.timer);
    workRef.current = null;
    setLiveWork(null);
    const secs = Math.max(1, Math.round((Date.now() - w.startedAt) / 1000));
    const stepText = w.steps.length ? ` · ${w.steps.length} ${w.steps.length === 1 ? "step" : "steps"}` : "";
    const summary = cancelled ? `Stopped after ${secs}s${stepText}` : `Worked for ${secs}s${stepText}`;
    return { summary, steps: w.steps.slice() };
  }, []);

  const loadChat = useCallback((key: string, histSource?: Record<string, ChatEntry>) => {
    const hist = histSource || stateRef.current.chatHistory;
    const entry = hist[key];
    if (!entry) return;
    setCurrentKey(key);
    setSessionId(entry.sessionId || (key.startsWith("local-") ? null : key));
    setNeedsFork(Boolean(entry.needsFork));
    setChatTitle(entry.title || "Untitled chat");
    setMessages(Array.isArray(entry.messages) ? entry.messages.slice() : []);
    setTotalTokens(entry.totalTokens || 0);
    setTimeout(scrollToBottom, 20);
  }, [scrollToBottom]);

  const startNewChat = useCallback(() => {
    setCurrentKey(null);
    setSessionId(null);
    setNeedsFork(false);
    setChatTitle("New chat");
    setMessages([]);
    setTotalTokens(0);
    setStreamingText(null);
  }, []);

  useEffect(() => {
    const closeMenus = () => {
      setOpenRowMenu(null);
      setSlashQuery(null);
    };
    document.addEventListener("click", closeMenus);

    let port: chrome.runtime.Port | null = null;
    try {
      port = chrome.runtime.connectNative(HOST_NAME);
      portRef.current = port;
      setConnected(true);

      port.onMessage.addListener((msg) => {
        switch (msg.type) {
          case "pong": {
            const confirmedGroup = normalizeBrowserGroup(msg.browserGroup);
            if (confirmedGroup) browserGroupRef.current = confirmedGroup;
            setHostStatus((s) => ({
              ...s,
              connected: true,
              opencodeAvailable: Boolean(msg.opencodeAvailable),
              ardiaAvailable: Boolean(msg.ardiaAvailable),
              browserGroup: confirmedGroup ?? s.browserGroup,
              browserToolsAvailable: Boolean(msg.browserToolsAvailable),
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
            setSelectedModel((prev) => prev || list[0]?.id || "");
            break;
          }
          case "session":
            if (msg.sessionId) {
              const oldKey = stateRef.current.currentKey;
              setSessionId(msg.sessionId);
              setNeedsFork(false);
              setCurrentKey(msg.sessionId);
              persist({ key: msg.sessionId, migrateFrom: oldKey, sessionId: msg.sessionId, needsFork: false });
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
              persist({ totalTokens: msg.totalTokens });
            }
            break;
          case "delta":
            if (!streamerRef.current) {
              accTextRef.current = "";
              setStreamingText("");
              streamerRef.current = createTextStreamer((p) => setStreamingText(p), scrollToBottom);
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
            if (finalReply) {
              const nextMsgs: ChatMessage[] = [...stateRef.current.messages, { role: "assistant", text: finalReply, workMeta }];
              setMessages(nextMsgs);
              persist({ messages: nextMsgs });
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
            persist({ messages: nextMsgs });
            break;
          }
        }
      });

      port.onDisconnect.addListener(() => {
        portRef.current = null;
        setConnected(false);
        setIsStreaming(false);
      });

      void resolveBrowserGroupHint(stateRef.current.settings.browserMode).then((group) => {
        browserGroupRef.current = group;
        try {
          port?.postMessage({ type: "ping", browserGroup: group });
        } catch {}
      });
      port.postMessage({ type: "list_models" });
    } catch {
      setConnected(false);
    }

    chrome.storage.local.get(
      ["chatHistory", "selectedModel", "selectedEffort", "settings", "quickPrompts", "lastChatKey"],
      (res) => {
        const mergedSettings: AppSettings = mergeAppSettings(res.settings as Partial<AppSettings>);
        setSettings(mergedSettings);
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

        const params = new URLSearchParams(location.search);
        const paramKey = params.get("chat");
        const initKey = (paramKey && hist[paramKey] ? paramKey : null) || (res.lastChatKey as string);
        if (initKey && hist[initKey]) {
          loadChat(initKey, hist);
        }
        const paramSettings = params.get("settings");
        if (paramSettings === "blocked" || paramSettings === "shortcuts" || paramSettings === "ai" || paramSettings === "general") {
          setSettingsInitialTab(paramSettings);
          setSettingsOpen(true);
        }
      }
    );

    return () => {
      document.removeEventListener("click", closeMenus);
      port?.disconnect();
    };
  }, [finishWork, loadChat, persist, scrollToBottom]);

  const slashMatches =
    slashQuery !== null
      ? quickPrompts.filter(
          (qp) =>
            !slashQuery ||
            qp.label.toLowerCase().includes(slashQuery.toLowerCase()) ||
            qp.prompt.toLowerCase().includes(slashQuery.toLowerCase())
        )
      : [];

  const dispatchToHost = (
    apiPrompt: string,
    files: AttachmentItem[] = [],
    tabContext: TabContext | null = null
  ) => {
    if (!portRef.current) return;
    setIsStreaming(true);
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (!workRef.current) return;
      const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      setLiveWork({ summary: `Working · ${secs}s`, steps: workRef.current.steps.slice() });
    }, 500);
    workRef.current = { startedAt, steps: [], timer };
    setLiveWork({ summary: "Working · 0s", steps: [] });

    const turnId = `fp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    endActiveTurn();
    activeTurnIdRef.current = turnId;
    const keepOpenedTabs =
      /\b(open|launch|go to|navigate to|pull up)\b.*\b(tab|page|site|url|link|https?:|\.com|\.org|\.io|\.dev)\b|\bopen\s+(https?:|www\.|[a-z0-9-]+\.[a-z]{2,})/i.test(
        apiPrompt
      );
    chrome.runtime.sendMessage(
      {
        type: "agent_turn_start",
        turnId,
        autoClose: settings.autoCloseBrowseTabs !== false,
        attachedTabIds: [],
        keepOpenedTabs,
      },
      () => { void chrome.runtime.lastError; }
    );

    const modelWithEffort = selectedModel && selectedEffort ? `${selectedModel}#${selectedEffort}` : selectedModel;
    portRef.current.postMessage({
      type: "send_message",
      sessionId,
      fork: Boolean(needsFork && sessionId),
      model: modelWithEffort,
      prompt: apiPrompt,
      files,
      autoApprove: true,
      autoCloseBrowseTabs: settings.autoCloseBrowseTabs !== false,
      tabContext,
      blockedWebsites: settings.blockedWebsites || [],
      agent: settings.agent,
      cwd: settings.cwd,
      browserGroup: browserGroupRef.current,
    });
  };

  const handleRegenerate = (assistantIdx: number) => {
    if (isStreaming || !portRef.current) return;
    let userIdx = assistantIdx - 1;
    while (userIdx >= 0 && messages[userIdx].role !== "user") userIdx--;
    if (userIdx < 0) return;
    const userMsg = messages[userIdx];
    const trimmedMsgs = messages.slice(0, userIdx + 1);
    setMessages(trimmedMsgs);
    persist({ messages: trimmedMsgs });
    dispatchToHost(userMsg.text, [], userMsg.tabContext || null);
  };

  const handleEditMessage = (userIdx: number, newText: string) => {
    if (isStreaming || !portRef.current) return;
    const oldMsg = messages[userIdx];
    if (!oldMsg || oldMsg.role !== "user") return;
    const trimmedMsgs = [...messages.slice(0, userIdx), { ...oldMsg, text: newText }];
    setMessages(trimmedMsgs);
    persist({ messages: trimmedMsgs });
    dispatchToHost(newText, [], oldMsg.tabContext || null);
  };

  const sendPrompt = async () => {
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

    const blockedHit = findBlockedTokenInText(apiPrompt, settings.blockedWebsites);
    if (blockedHit) {
      window.alert(`Cannot run prompt: references blocked website (${blockedHit}).`);
      return;
    }

    // Snapshot + clear composer immediately; context capture below is async.
    const filesToSend = attachments.slice();
    const attachmentsSnapshot = attachments.map((a) => ({
      name: a.name,
      mime: a.mime,
      previewUrl: a.previewUrl,
    }));
    setPrompt("");
    setActiveQuickPrompt(null);
    setSlashQuery(null);
    setAttachments([]);
    if (inputRef.current) inputRef.current.style.height = "auto";

    // Non-ardia group: attach active-tab title/URL plus readable page content.
    // Blocked active tabs simply get no context (full-page sends had none before).
    let tabContext: TabContext | null = null;
    if (settings.includeTabByDefault && browserGroupRef.current !== "ardia") {
      try {
        const [at] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (at?.id != null && at.url && !isUrlBlocked(at.url, settings.blockedWebsites)) {
          let domain = "";
          try {
            domain = new URL(at.url).hostname;
          } catch {}
          const base: TabContext = {
            id: at.id,
            title: at.title || "",
            url: at.url,
            domain,
            favIconUrl: at.favIconUrl,
          };
          const pc = hasCapturedContentForUrl(messages, base.url)
            ? null
            : await fetchPageContext(at.id);
          tabContext = pc ? withPageContext(base, pc) : base;
        }
      } catch {
        tabContext = null;
      }
    }

    const key = currentKey || sessionId || `local-${Date.now()}`;
    const nextTitle =
      chatTitle === "New chat"
        ? apiPrompt.replace(/\n/g, " ").slice(0, 36) + (apiPrompt.length > 36 ? "…" : "")
        : chatTitle;
    const userMsg: ChatMessage = {
      role: "user",
      text: apiPrompt,
      tabContext,
      attachments: attachmentsSnapshot,
    };
    const nextMsgs = [...messages, userMsg];

    setCurrentKey(key);
    setChatTitle(nextTitle);
    setMessages(nextMsgs);
    persist({ key, title: nextTitle, messages: nextMsgs });

    dispatchToHost(apiPrompt, filesToSend, tabContext);
  };

  // Compute References for Right Inspector
  const tabsMap = new Map<string, TabContext>();
  const mediaList: AttachmentItem[] = [];
  const toolSteps: WorkStep[] = [];
  const addLinkToMap = (rawUrl: string) => {
    const cleaned = rawUrl.replace(/[.,;:!?'"`)\]]+$/, "");
    if (!cleaned || tabsMap.has(cleaned)) return;
    let domain = cleaned;
    try {
      domain = new URL(cleaned).hostname.replace(/^www\./, "");
    } catch {}
    tabsMap.set(cleaned, { title: domain, url: cleaned, domain });
  };
  for (const m of messages) {
    if (m.tabContext?.url) tabsMap.set(m.tabContext.url, m.tabContext);
    for (const et of m.extraTabs || []) if (et?.url) tabsMap.set(et.url, et);
    const urls = (m.text || "").match(/https?:\/\/[^\s)]+/g) || [];
    for (const u of urls) addLinkToMap(u);
    for (const att of m.attachments || []) mediaList.push(att);
    for (const st of m.workMeta?.steps || []) {
      toolSteps.push(st);
      if (st.url) addLinkToMap(st.url);
      for (const u of st.urls || []) addLinkToMap(u);
    }
  }

  const historyEntries = Object.entries(chatHistory)
    .map(([key, val]) => ({ key, ...val }))
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (b.updatedAt || 0) - (a.updatedAt || 0))
    .filter((e) => !historyQuery.trim() || (e.title || "").toLowerCase().includes(historyQuery.trim().toLowerCase()));

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen) return;
      const sc = settings.shortcuts;
      if (matchesShortcut(e, sc.newChat)) {
        e.preventDefault();
        e.stopPropagation();
        startNewChat();
        setTimeout(() => inputRef.current?.focus(), 0);
        return;
      }
      if (matchesShortcut(e, sc.switchConversation)) {
        e.preventDefault();
        e.stopPropagation();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown, true);
    return () => window.removeEventListener("keydown", onGlobalKeyDown, true);
  }, [settingsOpen, settings.shortcuts]);

  return (
    <div className={`workspace ${refsOpen ? "" : "refs-collapsed"}`}>
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="brand">
            <img src="/icon.svg" alt="" className="brand-icon" />
            <span>Chat</span>
          </div>
          <div className="sidebar-top-actions">
            <button className="icon-btn" type="button" title="Settings" onClick={() => setSettingsOpen(true)}>
              <GearIcon />
            </button>
            <button className="icon-btn" type="button" title="New chat" onClick={startNewChat}>
              <ComposeIcon />
            </button>
          </div>
        </div>

        <div className="sidebar-search-wrap">
          <input
            ref={searchInputRef}
            className="sidebar-search"
            type="text"
            placeholder="Search chats..."
            value={historyQuery}
            onChange={(e) => setHistoryQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && historyEntries.length > 0) {
                e.preventDefault();
                loadChat(historyEntries[0].key);
                inputRef.current?.focus();
              } else if (e.key === "Escape") {
                e.preventDefault();
                inputRef.current?.focus();
              }
            }}
          />
        </div>

        <div className="history-list">
          {historyEntries.length === 0 ? (
            <div className="empty-muted" style={{ padding: 10 }}>No saved chats yet</div>
          ) : (
            historyEntries.map((e) => (
              <div
                key={e.key}
                className={`history-item ${e.key === currentKey ? "active" : ""} ${openRowMenu === e.key ? "menu-open" : ""}`}
                onClick={() => loadChat(e.key)}
              >
                {e.pinned && <PinIcon className="pin-indicator" />}
                <span className="history-item-title">{e.title || "Untitled chat"}</span>
                <button
                  className="history-more"
                  type="button"
                  title="Chat options"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setOpenRowMenu(openRowMenu === e.key ? null : e.key);
                  }}
                >
                  ⋯
                </button>
                {openRowMenu === e.key && (
                  <div className="row-menu" onClick={(ev) => ev.stopPropagation()}>
                    <button
                      className="row-menu-item"
                      type="button"
                      onClick={() => {
                        setOpenRowMenu(null);
                        const updated = {
                          ...chatHistory,
                          [e.key]: { ...chatHistory[e.key], pinned: !chatHistory[e.key]?.pinned },
                        };
                        setChatHistory(updated);
                        chrome.storage.local.set({ chatHistory: updated });
                      }}
                    >
                      {e.pinned ? "Unpin" : "Pin"}
                    </button>
                    <button
                      className="row-menu-item"
                      type="button"
                      onClick={() => {
                        setOpenRowMenu(null);
                        const next = window.prompt("Rename chat:", e.title || "Untitled chat");
                        if (next && next.trim()) {
                          const updated = { ...chatHistory, [e.key]: { ...chatHistory[e.key], title: next.trim() } };
                          setChatHistory(updated);
                          chrome.storage.local.set({ chatHistory: updated });
                          if (currentKey === e.key) setChatTitle(next.trim());
                        }
                      }}
                    >
                      Rename
                    </button>
                    <button
                      className="row-menu-item danger"
                      type="button"
                      onClick={() => {
                        setOpenRowMenu(null);
                        const updated = { ...chatHistory };
                        delete updated[e.key];
                        setChatHistory(updated);
                        chrome.storage.local.set({ chatHistory: updated });
                        if (currentKey === e.key) startNewChat();
                      }}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </aside>

      <main className="main-pane">
        <header className="main-header">
          <h1 className="chat-title">{chatTitle}</h1>
          <div className="main-header-right">
            {!connected && <span className="status-pill warn">Host offline</span>}
            <button
              className={`icon-btn ${refsOpen ? "active" : ""}`}
              type="button"
              title="Toggle references panel"
              onClick={() => setRefsOpen((v) => !v)}
            >
              <SidebarToggleIcon />
            </button>
          </div>
        </header>

        <section ref={canvasRef} className="chat-canvas">
          {messages.length === 0 && !liveWork && streamingText === null ? (
            <div className="empty-state">
              <div className="empty-title">Chat</div>
              <div className="empty-sub">Select a previous chat on the left or start a new conversation below.</div>
            </div>
          ) : (
            <ChatMessages
              messages={messages}
              liveWork={liveWork}
              streamingText={streamingText}
              isStreaming={isStreaming}
              onPreviewImage={(src, name) => setPreviewImg({ src, name: name || "Preview" })}
              onRegenerate={handleRegenerate}
              onEditMessage={handleEditMessage}
              isTabOpen={isTabOpen}
              onFocusTab={focusTab}
            />
          )}
        </section>

        <footer className="composer-wrap">
          <div className={`composer-card ${isStreaming ? "is-loading" : ""}`} style={{ position: "relative" }}>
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

            {attachments.length > 0 && (
              <div className="attachment-chips">
                {attachments.map((a, i) => (
                  <span key={`${a.name}-${i}`} className="attach-chip">{a.name}</span>
                ))}
              </div>
            )}
            <textarea
              ref={inputRef}
              className="prompt-input"
              rows={1}
              placeholder={activeQuickPrompt ? "Add extra instructions (optional)..." : "Give Chat a task or ask anything, / for prompts..."}
              value={prompt}
              onChange={(e) => {
                const val = e.target.value;
                setPrompt(val);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
                if (!activeQuickPrompt && /^\/([^\s]*)$/.test(val)) {
                  setSlashQuery(val.slice(1));
                  setSlashIndex(0);
                } else if (slashQuery !== null) {
                  setSlashQuery(null);
                }
              }}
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
                if (e.key === "Backspace" && !prompt && activeQuickPrompt) {
                  setActiveQuickPrompt(null);
                  return;
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendPrompt();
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
                    for (const file of Array.from(e.target.files || [])) {
                      if (file.size > 10 * 1024 * 1024) continue;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const r = String(reader.result || "");
                        setAttachments((prev) => [
                          ...prev,
                          {
                            name: file.name,
                            mime: file.type || "",
                            dataBase64: r.includes(",") ? r.split(",")[1] : r,
                            previewUrl: file.type?.startsWith("image/") ? r : "",
                          },
                        ]);
                      };
                      reader.readAsDataURL(file);
                    }
                    e.target.value = "";
                  }}
                />
                <button className="circle-btn" type="button" title="Attach file" onClick={() => fileInputRef.current?.click()}>
                  <PlusIcon />
                </button>
              </div>

              <div className="toolbar-right">
                <ModelEffortPicker
                  models={models}
                  selectedModel={selectedModel}
                  selectedEffort={selectedEffort}
                  onSelectModel={(id) => {
                    setSelectedModel(id);
                    chrome.storage.local.set({ selectedModel: id });
                  }}
                  onSelectEffort={(eff) => {
                    setSelectedEffort(eff);
                    chrome.storage.local.set({ selectedEffort: eff });
                  }}
                />
                <button
                  className="send-btn"
                  type="button"
                  disabled={!isStreaming && ((!prompt.trim() && !activeQuickPrompt) || !connected)}
                  onClick={sendPrompt}
                >
                  {isStreaming ? <StopIcon /> : <SendIcon />}
                </button>
              </div>
            </div>
          </div>
        </footer>
      </main>

      <aside className="refs-panel">
        <div className="refs-header">References & Context</div>

        <div className="refs-section">
          <div className="refs-section-title">Tabs & Links</div>
          <div className="refs-list">
            {tabsMap.size === 0 ? (
              <div className="empty-muted">No tabs or links in this chat</div>
            ) : (
              Array.from(tabsMap.values()).map((t) => {
                const open = isTabOpen(t);
                return (
                  <a
                    key={t.url}
                    className="ref-tab-card"
                    href={t.url}
                    target="_blank"
                    rel="noreferrer"
                    title={open ? `Focus open tab: ${t.title || t.url}` : (t.title || t.url)}
                    onClick={(e) => {
                      if (open && focusTab(t)) e.preventDefault();
                    }}
                  >
                    {t.favIconUrl && <img className="ref-tab-icon" src={t.favIconUrl} alt="" />}
                    <div className="ref-tab-meta">
                      <div className="ref-tab-title">{t.title || t.domain}</div>
                      <div className="ref-tab-url">{t.domain || t.url}</div>
                    </div>
                  </a>
                );
              })
            )}
          </div>
        </div>

        <div className="refs-section">
          <div className="refs-section-title">Media & Files</div>
          <div className="refs-media-grid">
            {mediaList.length === 0 ? (
              <div className="empty-muted">No attachments in this chat</div>
            ) : (
              mediaList.map((a, i) => (
                <div
                  key={i}
                  className="ref-media-card"
                  style={a.previewUrl ? { cursor: "zoom-in" } : undefined}
                  onClick={() => a.previewUrl && setPreviewImg({ src: a.previewUrl, name: a.name })}
                >
                  {a.previewUrl && <img className="ref-media-thumb" src={a.previewUrl} alt="" />}
                  <div>{a.name}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="refs-section">
          <div className="refs-section-title">Tool Activity</div>
          <div className="refs-list">
            {toolSteps.length === 0 ? (
              <div className="empty-muted">No tool calls recorded</div>
            ) : (
              toolSteps.map((t, i) => {
                const cleanDetail =
                  t.detail && t.detail.trim().toLowerCase() !== t.name.trim().toLowerCase() ? t.detail.trim() : "";
                const extraUrls = (t.urls || []).filter((u) => u !== t.url);
                return (
                  <div key={i} className="ref-tool-item">
                    <div className="ref-tool-head">
                      <span className="ref-tool-name">{t.name}</span>
                      {t.status && <span className="ref-tool-status">{t.status}</span>}
                    </div>
                    {t.url ? (
                      <a
                        className="ref-tool-link"
                        href={t.url}
                        target="_blank"
                        rel="noreferrer"
                        title={t.url}
                      >
                        {t.url.replace(/^https?:\/\//i, "")}
                      </a>
                    ) : cleanDetail ? (
                      <div className="ref-tool-detail" title={cleanDetail}>
                        {cleanDetail}
                      </div>
                    ) : null}
                    {extraUrls.length > 0 && (
                      <div className="ref-tool-sources">
                        {extraUrls.map((u) => {
                          let label = u.replace(/^https?:\/\//i, "");
                          try {
                            const parsed = new URL(u);
                            label = parsed.hostname.replace(/^www\./, "") + (parsed.pathname !== "/" ? parsed.pathname : "");
                          } catch {}
                          return (
                            <a key={u} className="ref-tool-source-pill" href={u} target="_blank" rel="noreferrer" title={u}>
                              {label}
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsInitialTab}
        onClose={() => {
          setSettingsOpen(false);
          setSettingsInitialTab("general");
        }}
        settings={settings}
        onSaveSettings={(next) => {
          setSettings(next);
          applyTheme(next.theme);
          if (next.defaultModel) {
            setSelectedModel(next.defaultModel);
            setSelectedEffort(next.defaultEffort || "");
            chrome.storage.local.set({ selectedModel: next.defaultModel, selectedEffort: next.defaultEffort || "" });
          }
          chrome.storage.local.set({ settings: next });
        }}
        quickPrompts={quickPrompts}
        onUpdateQuickPrompts={(next) => {
          setQuickPrompts(next);
          chrome.storage.local.set({ quickPrompts: next });
        }}
        models={models}
        hostStatus={hostStatus}
        showStatusPills
        showDeleteAll
        onDeleteAllChats={() => {
          setChatHistory({});
          chrome.storage.local.set({ chatHistory: {}, tabSessions: {}, lastChatKey: null });
          startNewChat();
        }}
      />

      <ImageLightbox
        src={previewImg?.src || null}
        name={previewImg?.name}
        onClose={() => setPreviewImg(null)}
      />
    </div>
  );
};
