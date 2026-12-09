import { resolveBrowserGroupHint } from "../shared/browserGroup";
import { HOST_NAME } from "../shared/constants";
import { findMatchingBlockRule, isUrlBlocked, normalizeBlockedWebsites } from "../shared/siteBlock";
import type { ChatEntry, ChatMessage } from "../shared/types";

let cachedBlockedWebsites: string[] | null = null;

async function getBlockedWebsites(): Promise<string[]> {
  if (cachedBlockedWebsites !== null) return cachedBlockedWebsites;
  try {
    const res = await chrome.storage.local.get(["settings"]);
    cachedBlockedWebsites = normalizeBlockedWebsites(
      (res?.settings as { blockedWebsites?: unknown } | undefined)?.blockedWebsites
    );
    return cachedBlockedWebsites;
  } catch {
    return [];
  }
}

void getBlockedWebsites();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) {
    cachedBlockedWebsites = normalizeBlockedWebsites(
      (changes.settings.newValue as { blockedWebsites?: unknown } | undefined)?.blockedWebsites
    );
  }
});

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error("setPanelBehavior error:", error));

// Keep focus on the user's current tab & auto-close research tabs opened by the agent
interface ActiveTurnInfo {
  startedAt: number;
  autoClose: boolean;
  keepOpenedTabs: boolean;
  attachedTabIds: Set<number>;
}

const lastUserTabByWindow = new Map<number, number>();
const activeAgentTurns = new Map<string, ActiveTurnInfo>();
const agentCreatedTabs = new Map<number, { autoClose: boolean }>();
let sidepanelFocused = false;

function closeAgentCreatedTabs() {
  const toClose: number[] = [];
  for (const [tabId, meta] of agentCreatedTabs.entries()) {
    if (meta.autoClose) toClose.push(tabId);
  }
  agentCreatedTabs.clear();
  if (toClose.length > 0) {
    chrome.tabs.remove(toClose).catch(() => {});
  }
}

function pruneExpiredTurns() {
  const now = Date.now();
  for (const [id, info] of activeAgentTurns.entries()) {
    if (now - info.startedAt > 10 * 60 * 1000) activeAgentTurns.delete(id);
  }
  if (activeAgentTurns.size === 0 && agentCreatedTabs.size > 0) {
    closeAgentCreatedTabs();
  }
}

function seedActiveTabs() {
  chrome.tabs.query({ active: true }, (tabs) => {
    for (const t of tabs) {
      if (typeof t.windowId === "number" && typeof t.id === "number" && !agentCreatedTabs.has(t.id)) {
        lastUserTabByWindow.set(t.windowId, t.id);
      }
    }
  });
}

seedActiveTabs();

function isUserInternalNewTab(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  return (
    trimmed.startsWith("chrome://") ||
    trimmed.startsWith("ardia://") ||
    trimmed.startsWith("chrome-extension://") ||
    trimmed.startsWith("edge://")
  );
}

function shouldAutoCloseCurrentTurns(): boolean {
  for (const info of activeAgentTurns.values()) {
    if (info.autoClose && !info.keepOpenedTabs) return true;
  }
  return false;
}

function isAttachedTab(tabId: number): boolean {
  for (const info of activeAgentTurns.values()) {
    if (info.attachedTabIds.has(tabId)) return true;
  }
  return false;
}

function enableAgentTabGuard(tabId: number) {
  chrome.tabs.sendMessage(tabId, { type: "set_agent_tab_guard", enabled: true }, () => {
    void chrome.runtime.lastError;
  });
}

function restoreUserTab(windowId: number | undefined, ignoreTabId: number) {
  if (typeof windowId !== "number") return;
  const prevTabId = lastUserTabByWindow.get(windowId);
  if (typeof prevTabId !== "number" || prevTabId === ignoreTabId) return;
  chrome.tabs.update(prevTabId, { active: true }).catch(() => {});
  // Re-check shortly after in case Ardia's native UI activates the new tab asynchronously
  setTimeout(() => {
    if (activeAgentTurns.size === 0) return;
    chrome.tabs.query({ active: true, windowId }, (tabs) => {
      const cur = tabs[0];
      if (cur?.id && agentCreatedTabs.has(cur.id)) {
        const targetId = lastUserTabByWindow.get(windowId);
        if (typeof targetId === "number" && targetId !== cur.id) {
          chrome.tabs.update(targetId, { active: true }).catch(() => {});
        }
      }
    });
  }, 90);
}

chrome.tabs.onCreated.addListener((tab) => {
  pruneExpiredTurns();
  if (activeAgentTurns.size === 0) return;
  if (typeof tab.id !== "number") return;

  const rawUrl = tab.pendingUrl || tab.url || "";
  // CDP Target.createTarget often fires onCreated with empty URL "" or "about:blank" or http(s)://
  const isNoOpenerAgentTab = typeof tab.openerTabId !== "number" && !isUserInternalNewTab(rawUrl);
  // Child tabs spawned via target="_blank" or window.open from an agent-owned tab
  const isChildOfAgentTab = typeof tab.openerTabId === "number" && agentCreatedTabs.has(tab.openerTabId);
  // Popup tabs spawned from the user's attached tab while user isn't interacting with it
  const isAttachedPopupTab =
    typeof tab.openerTabId === "number" &&
    isAttachedTab(tab.openerTabId) &&
    (tab.openerTabId !== lastUserTabByWindow.get(tab.windowId ?? -1) || sidepanelFocused);

  if (!isNoOpenerAgentTab && !isChildOfAgentTab && !isAttachedPopupTab) return;

  agentCreatedTabs.set(tab.id, { autoClose: shouldAutoCloseCurrentTurns() });
  enableAgentTabGuard(tab.id);
  if (tab.active) {
    restoreUserTab(tab.windowId, tab.id);
  }
});

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (!agentCreatedTabs.has(tabId)) return;
  if (info.url && isUserInternalNewTab(info.url)) {
    // User pressed Cmd+T and it navigated to a browser internal new-tab page — never touch it
    agentCreatedTabs.delete(tabId);
    return;
  }
  if (info.status === "loading" || info.status === "complete") {
    enableAgentTabGuard(tabId);
  }
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  pruneExpiredTurns();
  if (activeAgentTurns.size > 0 && agentCreatedTabs.has(activeInfo.tabId)) {
    restoreUserTab(activeInfo.windowId, activeInfo.tabId);
    return;
  }
  lastUserTabByWindow.set(activeInfo.windowId, activeInfo.tabId);
});

chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  agentCreatedTabs.delete(tabId);
  if (lastUserTabByWindow.get(removeInfo.windowId) === tabId) {
    lastUserTabByWindow.delete(removeInfo.windowId);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "check_agent_tab_guard") {
    const tabId = sender?.tab?.id;
    sendResponse({ isAgentTab: typeof tabId === "number" && agentCreatedTabs.has(tabId) });
    return;
  }
  if (msg?.type === "agent_panel_focus") {
    sidepanelFocused = Boolean(msg.focused);
    return;
  }
  if (msg?.type === "agent_turn_start" && typeof msg.turnId === "string") {
    pruneExpiredTurns();
    seedActiveTabs();
    const ids = Array.isArray(msg.attachedTabIds)
      ? msg.attachedTabIds.filter((x: unknown): x is number => typeof x === "number")
      : [];
    activeAgentTurns.set(msg.turnId, {
      startedAt: Date.now(),
      autoClose: msg.autoClose !== false,
      keepOpenedTabs: Boolean(msg.keepOpenedTabs),
      attachedTabIds: new Set(ids),
    });
    return;
  }
  if (msg?.type === "agent_turn_end" && typeof msg.turnId === "string") {
    activeAgentTurns.delete(msg.turnId);
    if (activeAgentTurns.size === 0) {
      closeAgentCreatedTabs();
    }
    return;
  }
  if (msg?.type === "close_side_panel") {
    void (async () => {
      try {
        const currentWindow = await chrome.windows.getCurrent().catch(() => undefined);
        const [activeTab] =
          currentWindow?.id != null
            ? await chrome.tabs.query({ active: true, windowId: currentWindow.id })
            : await chrome.tabs.query({ active: true, currentWindow: true });
        const windowId = sender?.tab?.windowId ?? currentWindow?.id ?? activeTab?.windowId;
        const tabId = sender?.tab?.id ?? activeTab?.id;

        // Preferred: sidePanel.close() (Chromium 141+). Our panel is global, so
        // close by window; fall back to tabId, then to the legacy global
        // disable trick for older Chromium forks without close().
        const sidePanel = chrome.sidePanel as unknown as {
          close?: (options: { windowId?: number; tabId?: number }) => Promise<void>;
        };
        let closed = false;
        if (typeof sidePanel.close === "function") {
          if (windowId != null) {
            try {
              await sidePanel.close({ windowId });
              closed = true;
            } catch {}
          }
          if (!closed && tabId != null) {
            try {
              await sidePanel.close({ tabId });
              closed = true;
            } catch {}
          }
        }
        if (!closed) {
          await chrome.sidePanel.setOptions({ enabled: false }).catch(() => {});
          setTimeout(() => {
            void chrome.sidePanel.setOptions({ enabled: true }).catch(() => {});
          }, 350);
        }
      } catch {}
    })();
    return;
  }
  if (msg?.type === "preview_image" && typeof msg.src === "string") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (!tabId) {
        sendResponse({ ok: false });
        return;
      }
      chrome.tabs.sendMessage(tabId, { type: "open_image_lightbox", src: msg.src, name: msg.name || "Preview" }, () => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false });
        } else {
          sendResponse({ ok: true });
        }
      });
    });
    return true;
  }
  if (msg?.type === "open_fullpage") {
    const params = new URLSearchParams();
    if (typeof msg.chatKey === "string" && msg.chatKey) params.set("chat", msg.chatKey);
    if (typeof msg.settingsTab === "string" && msg.settingsTab) params.set("settings", msg.settingsTab);
    const qs = params.toString() ? `?${params.toString()}` : "";
    chrome.tabs.create({ url: chrome.runtime.getURL(`fullpage.html${qs}`) }, (tab) => {
      if (tab?.id) {
        chrome.sidePanel.setOptions({ tabId: tab.id, enabled: false }).catch(() => {});
      }
    });
  } else if (msg?.type === "attach_selection" && msg.text) {
    const targetUrl = String(msg.url || sender?.tab?.url || "");
    void getBlockedWebsites().then((blocked) => {
      if (isUrlBlocked(targetUrl, blocked)) return;
      const selection = { text: msg.text, title: msg.title || "", url: msg.url || "", ts: Date.now() };
      if (sender?.tab?.windowId) {
        chrome.sidePanel.open({ windowId: sender.tab.windowId }).catch(() => {});
      }
      chrome.storage.local.set({ pendingSelection: selection });
      chrome.runtime.sendMessage({ type: "selection_attached", selection }, () => {
        void chrome.runtime.lastError;
      });
    });
  } else if (msg?.type === "continue_in_chat") {
    const senderUrl = String(sender?.tab?.url || "");
    void getBlockedWebsites().then((blocked) => {
      if (isUrlBlocked(senderUrl, blocked)) return;
      if (sender?.tab?.windowId) {
        chrome.sidePanel.open({ windowId: sender.tab.windowId }).catch(() => {});
      }
      const chatKey: string = msg.sessionId || `local-${Date.now()}`;
      chrome.storage.local.get(["chatHistory", "tabSessions"], (res) => {
        const chatHistory: Record<string, ChatEntry> = (res.chatHistory as Record<string, ChatEntry>) || {};
        const tabSessions: Record<string, string> = (res.tabSessions as Record<string, string>) || {};
        chatHistory[chatKey] = {
          sessionId: msg.sessionId || null,
          needsFork: Boolean(msg.sessionId),
          title: msg.title || "Continued chat",
          messages: Array.isArray(msg.messages) ? (msg.messages as ChatMessage[]) : [],
          totalTokens: 0,
          updatedAt: Date.now(),
        };
        if (sender?.tab?.id) {
          tabSessions[String(sender.tab.id)] = chatKey;
        }
        chrome.storage.local.set({ chatHistory, tabSessions, lastChatKey: chatKey, pendingChatKey: chatKey }, () => {
          chrome.runtime.sendMessage({ type: "continue_chat_ready", chatKey }, () => {
            void chrome.runtime.lastError;
          });
        });
      });
    });
  } else if (msg?.type === "start_capture") {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const activeTab = tabs[0];
      if (!activeTab?.id || !activeTab.windowId) return;
      const blocked = await getBlockedWebsites();
      const matched = findMatchingBlockRule(activeTab.url, blocked);
      if (matched) {
        chrome.runtime.sendMessage(
          { type: "capture_error", message: `Blocked on this website (${matched}).` },
          () => { void chrome.runtime.lastError; }
        );
        return;
      }
      chrome.tabs.captureVisibleTab(activeTab.windowId, { format: "png" }, (dataUrl) => {
        if (chrome.runtime.lastError || !dataUrl || !activeTab.id) {
          chrome.runtime.sendMessage(
            { type: "capture_error", message: chrome.runtime.lastError?.message || "Cannot capture this tab." },
            () => { void chrome.runtime.lastError; }
          );
          return;
        }
        chrome.tabs.sendMessage(activeTab.id, { type: "open_capture_overlay", imageDataUrl: dataUrl }, () => {
          if (chrome.runtime.lastError) {
            chrome.runtime.sendMessage(
              { type: "capture_error", message: "Refresh this page once to enable Capture on it." },
              () => { void chrome.runtime.lastError; }
            );
          }
        });
      });
    });
  } else if (msg?.type === "cancel_capture") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (!tabId) return;
      chrome.tabs.sendMessage(tabId, { type: "close_capture_overlay" }, () => {
        void chrome.runtime.lastError;
      });
    });
  } else if (msg?.type === "capture_complete" && msg.dataUrl) {
    const capture = {
      name: `capture-${Date.now()}.jpg`,
      mime: "image/jpeg",
      dataBase64: String(msg.dataUrl).split(",")[1] || "",
      previewUrl: String(msg.dataUrl),
    };
    chrome.runtime.sendMessage({ type: "capture_attached", capture }, () => {
      void chrome.runtime.lastError;
    });
  }
});

// Inline Quick-Prompt streaming port from content.js -> Native Messaging host
chrome.runtime.onConnect.addListener((contentPort) => {
  if (contentPort.name !== "ardia-inline-prompt") return;

  let hostPort: chrome.runtime.Port | null = null;

  contentPort.onMessage.addListener((msg) => {
    if (msg?.type === "run_inline") {
      if (hostPort) {
        try { hostPort.disconnect(); } catch {}
        hostPort = null;
      }
      chrome.storage.local.get(["selectedModel", "selectedEffort", "settings"], (res) => {
        const settings = (res.settings || {}) as Record<string, unknown>;
        const blocked = normalizeBlockedWebsites(settings.blockedWebsites);
        const tabUrl = String(contentPort.sender?.tab?.url || msg?.tabContext?.url || "");
        const matchedRule = findMatchingBlockRule(tabUrl, blocked);
        if (matchedRule) {
          contentPort.postMessage({
            type: "error",
            message: `AI features are blocked on this website (${matchedRule}).`,
          });
          return;
        }
        const useSelectionModel = Boolean(settings.selectionModel);
        const baseModel = useSelectionModel
          ? (settings.selectionModel as string)
          : (settings.defaultModel as string) || (res.selectedModel as string) || "";
        const effort = useSelectionModel
          ? (settings.selectionEffort as string) || ""
          : settings.defaultModel
            ? (settings.defaultEffort as string) || ""
            : (res.selectedEffort as string) || "";
        const model = baseModel && effort ? `${baseModel}#${effort}` : baseModel;

        try {
          hostPort = chrome.runtime.connectNative(HOST_NAME);
        } catch (err) {
          contentPort.postMessage({ type: "error", message: `Host offline: ${(err as Error).message}` });
          return;
        }

        hostPort.onMessage.addListener((hMsg) => {
          try {
            if (hMsg.type === "session" || hMsg.type === "delta" || hMsg.type === "done" || hMsg.type === "error") {
              contentPort.postMessage(hMsg);
            }
          } catch {}
          if (hMsg.type === "done" || hMsg.type === "error") {
            try { hostPort?.disconnect(); } catch {}
            hostPort = null;
          }
        });

        hostPort.onDisconnect.addListener(() => {
          hostPort = null;
        });

        const inlinePrompt = msg.sessionId
          ? msg.prompt
          : `${msg.prompt}\n\nSelected text:\n"""\n${msg.selectedText || ""}\n"""\n\nAnswer directly and concisely based on the selected text above. Do not use browser tools unless explicitly asked.`;

        void resolveBrowserGroupHint(
          (settings.browserMode as "auto" | "ardia" | "non-ardia" | undefined) || "auto"
        ).then((browserGroup) => {
          hostPort?.postMessage({
            type: "send_message",
            sessionId: msg.sessionId || null,
            model,
            prompt: inlinePrompt,
            selectedQuote: "",
            tabContext: null,
            autoApprove: false,
            archived: true,
            blockedWebsites: blocked,
            agent: (settings.agent as string) || "",
            cwd: (settings.cwd as string) || "~/ardia-side-chat",
            browserGroup,
          });
        });
      });
    } else if (msg?.type === "abort" && hostPort) {
      try {
        hostPort.postMessage({ type: "abort" });
        hostPort.disconnect();
      } catch {}
      hostPort = null;
    }
  });

  contentPort.onDisconnect.addListener(() => {
    if (hostPort) {
      try {
        hostPort.postMessage({ type: "abort" });
        hostPort.disconnect();
      } catch {}
      hostPort = null;
    }
  });
});
