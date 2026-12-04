import { HOST_NAME } from "../shared/constants";
import type { ChatEntry, ChatMessage } from "../shared/types";

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error("setPanelBehavior error:", error));

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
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
    const qs = msg.chatKey ? `?chat=${encodeURIComponent(msg.chatKey)}` : "";
    chrome.tabs.create({ url: chrome.runtime.getURL(`fullpage.html${qs}`) }, (tab) => {
      if (tab?.id) {
        chrome.sidePanel.setOptions({ tabId: tab.id, enabled: false }).catch(() => {});
      }
    });
  } else if (msg?.type === "attach_selection" && msg.text) {
    const selection = { text: msg.text, title: msg.title || "", url: msg.url || "", ts: Date.now() };
    if (sender?.tab?.windowId) {
      chrome.sidePanel.open({ windowId: sender.tab.windowId }).catch(() => {});
    }
    chrome.storage.local.set({ pendingSelection: selection });
    chrome.runtime.sendMessage({ type: "selection_attached", selection }, () => {
      void chrome.runtime.lastError;
    });
  } else if (msg?.type === "continue_in_chat") {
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
  } else if (msg?.type === "start_capture") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const activeTab = tabs[0];
      if (!activeTab?.id || !activeTab.windowId) return;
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

        hostPort.postMessage({
          type: "send_message",
          sessionId: msg.sessionId || null,
          model,
          prompt: inlinePrompt,
          selectedQuote: "",
          tabContext: null,
          autoApprove: false,
          archived: true,
          agent: (settings.agent as string) || "",
          cwd: (settings.cwd as string) || "~/ardia-side-chat",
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
